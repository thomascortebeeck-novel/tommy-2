import { api } from '@/integrations/api/client';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';

export interface CreateTicketParams {
  userId: string;
  title: string;
  description: string;
  imageFile?: File;
  priority?: 'low' | 'medium' | 'high';
}

export interface Ticket {
  id: string;
  user_id: string;
  title: string;
  description: string;
  image_url?: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
}

export const createTicket = async (params: CreateTicketParams): Promise<Ticket> => {
  const { userId, title, description, imageFile, priority = 'medium' } = params;

  let imageUrl: string | null = null;

  // Upload image to Firebase Storage if provided
  if (imageFile) {
    const fileExt = imageFile.name.split('.').pop();
    const fileName = `ticket-images/${userId}/${Date.now()}.${fileExt}`;

    const storageRef = ref(storage, fileName);
    await uploadBytes(storageRef, imageFile, { contentType: imageFile.type });
    imageUrl = await getDownloadURL(storageRef);
  }

  const ticket = await api.post<Ticket>('/api/tickets', {
    title,
    description,
    image_url: imageUrl,
    priority,
  });

  return ticket;
};

export const listUserTickets = async (_userId: string): Promise<Ticket[]> => {
  return api.get<Ticket[]>('/api/tickets');
};

export const updateTicketStatus = async (ticketId: string, status: string): Promise<void> => {
  await api.patch(`/api/tickets/${ticketId}`, { status });
};

export const deleteTicket = async (ticketId: string): Promise<void> => {
  await api.delete(`/api/tickets/${ticketId}`);
};
