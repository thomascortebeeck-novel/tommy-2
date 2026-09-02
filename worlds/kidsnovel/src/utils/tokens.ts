import { api } from '@/integrations/api/client';

export const getTokenBalance = async (_userId: string): Promise<number> => {
  try {
    const data = await api.get<{ balance: number }>('/api/tokens/balance');
    return data?.balance || 0;
  } catch (error) {
    console.error('Error getting token balance:', error);
    return 0;
  }
};

export const debitTokens = async (
  _userId: string,
  amount: number,
  reason: string,
  refType: string,
  refId: string
): Promise<void> => {
  await api.post('/api/tokens/debit', { amount, reason, ref_type: refType, ref_id: refId });
};

export const shouldUseTokens = (): boolean => {
  return true;
};

export const chargeTokenForCharacter = async (
  _userId: string,
  characterId: string,
  _currentBalance: number
): Promise<void> => {
  await api.post('/api/tokens/debit', {
    amount: 1,
    reason: 'character_approved',
    ref_type: 'character',
    ref_id: characterId,
  });
};
