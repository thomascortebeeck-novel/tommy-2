import { Router, Request, Response } from 'express';
import { query, queryOne, requireAuth, sendSlackAlert } from '@kidsnovel/shared';

const router = Router();

const ADMIN_EMAILS = ['thomas.cortebeeck@kids-novel.com', 'thomas@novel-experience.com', 'thomas.cortebeeck@streamz.be'];
const LINEAR_STATUS_MAP: Record<string, string> = {
  'open': 'Backlog',
  'in-progress': 'In Progress',
  'in-review': 'In Review',
  'resolved': 'Done',
  'closed': 'Canceled',
};
const REVERSE_LINEAR_STATUS: Record<string, string> = {
  'Backlog': 'open',
  'Todo': 'open',
  'In Progress': 'in-progress',
  'In Review': 'in-review',
  'Done': 'resolved',
  'Canceled': 'closed',
  'Duplicate': 'closed',
};

// Ensure all runtime-added columns exist
async function ensureColumns() {
  try {
    await query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS linear_issue_id TEXT');
    await query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS linear_issue_url TEXT');
    await query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS story_id UUID');
    await query('ALTER TABLE tickets ADD COLUMN IF NOT EXISTS page_no INTEGER');
  } catch {}
}

// Helper: update Linear issue status
async function updateLinearStatus(linearIssueId: string, statusName: string) {
  const linearApiKey = process.env.LINEAR_API_KEY;
  if (!linearApiKey || !linearIssueId) return;

  try {
    // Get team states to find the right state ID
    const teamResp = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { 'Authorization': linearApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `query { workflowStates(filter: { name: { eq: "${statusName}" } }) { nodes { id name } } }`,
      }),
    });
    const teamResult: any = await teamResp.json();
    const stateId = teamResult.data?.workflowStates?.nodes?.[0]?.id;
    if (!stateId) return;

    await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { 'Authorization': linearApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation { issueUpdate(id: "${linearIssueId}", input: { stateId: "${stateId}" }) { success } }`,
      }),
    });
    console.log(`[Linear] Updated issue ${linearIssueId} → ${statusName}`);
  } catch (error) {
    console.error('[Linear] Status update failed:', error);
  }
}

// GET /api/tickets — list user's tickets
router.get('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const tickets = await query(
      'SELECT * FROM tickets WHERE user_id = $1 ORDER BY created_at DESC',
      [req.userId]
    );
    res.json(tickets);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/tickets/admin/all — list ALL tickets (admin only)
router.get('/admin/all', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!ADMIN_EMAILS.includes(req.userEmail || '')) {
      res.status(403).json({ error: 'Admin access required' }); return;
    }
    await ensureColumns();
    const tickets = await query('SELECT * FROM tickets ORDER BY created_at DESC');
    res.json(tickets);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/tickets — create a support ticket
router.post('/', requireAuth, async (req: Request, res: Response) => {
  try {
    const { title, description, priority, image_url, story_id, page_no } = req.body;
    await ensureColumns();

    const ticket = await queryOne(
      `INSERT INTO tickets (user_id, title, description, priority, status, image_url, story_id, page_no)
       VALUES ($1, $2, $3, $4, 'open', $5, $6, $7) RETURNING *`,
      [req.userId, title, description, priority || 'medium', image_url, story_id || null, page_no ?? null]
    );

    res.json(ticket);
  } catch (error: any) {
    console.error('Error creating ticket:', error);
    sendSlackAlert({
      severity: 'warning',
      title: 'Support ticket submission failed',
      fields: {
        'User ID': req.userId || 'unknown',
        Error: error?.message || String(error),
        Note: 'User tried to submit a ticket and got a 500. They may email support directly instead.',
      },
    }).catch(() => {});
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/tickets/:id — update ticket status (admin, syncs to Linear)
router.patch('/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!ADMIN_EMAILS.includes(req.userEmail || '')) {
      res.status(403).json({ error: 'Admin access required' }); return;
    }

    const { status } = req.body;
    const ticket = await queryOne(
      'UPDATE tickets SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    if (!ticket) { res.status(404).json({ error: 'Ticket not found' }); return; }

    // Sync status to Linear if linked
    if (ticket.linear_issue_id && LINEAR_STATUS_MAP[status]) {
      updateLinearStatus(ticket.linear_issue_id, LINEAR_STATUS_MAP[status]).catch(() => {});
    }

    res.json(ticket);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/tickets/linear — create Linear issue and link to ticket
router.post('/linear', requireAuth, async (req: Request, res: Response) => {
  try {
    const linearApiKey = process.env.LINEAR_API_KEY;
    if (!linearApiKey) throw new Error('LINEAR_API_KEY not configured');

    const { title, description, priority, userEmail, userName, ticketId, imageUrls, story_id, page_no } = req.body;
    await ensureColumns();

    const getPriorityValue = (p: string) => {
      switch (p) { case 'high': return 1; case 'medium': return 2; case 'low': return 3; default: return 4; }
    };

    let teamId = process.env.LINEAR_TEAM_ID;
    if (!teamId) {
      const teamResp = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: { 'Authorization': linearApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: `query { teams(first: 50) { nodes { id name } } }` }),
      });
      const teamResult: any = await teamResp.json();
      teamId = teamResult.data?.teams?.nodes?.[0]?.id;
    }

    let issueDescription = `**User:** ${userName || 'Unknown'} (${userEmail || 'No email'})\n\n**Priority:** ${priority}\n\n**Description:**\n${description}`;
    if (story_id) {
      const pageLabel = page_no != null ? ` — Page ${page_no}` : '';
      issueDescription += `\n\n**Story reference:** [story-${story_id}](https://kidsnovel.com/app/stories/${story_id})${pageLabel}`;
    }
    if (imageUrls?.length) {
      issueDescription += '\n\n**Attached Images:**\n';
      imageUrls.forEach((url: string) => { issueDescription += `\n![attachment](${url})\n`; });
    }

    const response = await fetch('https://api.linear.app/graphql', {
      method: 'POST',
      headers: { 'Authorization': linearApiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: `mutation CreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier title url } } }`,
        variables: {
          input: { title, description: issueDescription, priority: getPriorityValue(priority), ...(teamId ? { teamId } : {}) },
        },
      }),
    });

    const result: any = await response.json();
    const issue = result.data?.issueCreate?.issue;
    if (!issue) throw new Error('Failed to create Linear issue');

    // Link Linear issue to the DB ticket
    if (ticketId) {
      await query(
        'UPDATE tickets SET linear_issue_id = $1, linear_issue_url = $2 WHERE id = $3',
        [issue.id, issue.url, ticketId]
      );
    }

    res.json({ success: true, linearIssue: issue });
  } catch (error: any) {
    console.error('Error creating Linear issue:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/tickets/webhook/linear — Linear webhook for status changes
router.post('/webhook/linear', async (req: Request, res: Response) => {
  try {
    const { action, data, type } = req.body;

    // Linear sends Issue updates
    if (type === 'Issue' && action === 'update' && data?.state?.name) {
      const linearIssueId = data.id;
      const linearStatus = data.state.name;
      const kidsnovelStatus = REVERSE_LINEAR_STATUS[linearStatus];

      if (kidsnovelStatus && linearIssueId) {
        await ensureColumns();
        const result = await query(
          'UPDATE tickets SET status = $1, updated_at = NOW() WHERE linear_issue_id = $2',
          [kidsnovelStatus, linearIssueId]
        );
        console.log(`[Linear Webhook] Issue ${linearIssueId} → ${linearStatus} → ${kidsnovelStatus}`);
      }
    }

    res.json({ received: true });
  } catch (error: any) {
    console.error('Linear webhook error:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
