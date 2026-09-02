import { api } from '@/integrations/api/client';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';

export interface CreateCharacterParams {
  userId: string;
  styleId: string;
  targetAge: number;
  gender: 'male' | 'female';
  sourceUrl: string;
  renderUrl: string;
  name?: string;
}

export interface N8nWebhookPayload {
  character: {
    age: number;
    style_id: string;
    image_url: string;
    name?: string;
  };
  user_id: string;
}

export const callN8nWebhook = async (payload: N8nWebhookPayload): Promise<any> => {
  const response = await fetch('https://thomascortebeeck.app.n8n.cloud/webhook/character', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`N8n webhook failed: ${response.status} ${response.statusText}`);
  }

  return await response.json();
};

export const saveApprovedCharacter = async (params: CreateCharacterParams & { generatedImageUrl?: string; requestId?: string }) => {
  // This function is no longer needed — character creation is handled by the API
  throw new Error('Use createCharacter() instead — character creation is handled by the Cloud Run API');
};

export const createCharacter = async (params: CreateCharacterParams) => {
  const { userId, styleId, targetAge, gender, sourceUrl, name } = params;

  const characterName = name || `Character ${Date.now()}`;

  console.log('Calling create-character API with payload');

  const data = await api.post('/api/characters/generate', {
    character: {
      age: targetAge,
      gender,
      style_id: styleId,
      image_url: sourceUrl,
      name: characterName,
    },
  });

  console.log('Create-character response:', data);

  return {
    character: data.character,
    requestId: data.character?.request_id,
    characterData: {
      name: characterName,
      styleId,
      targetAge,
      gender,
      sourceUrl,
      userId,
    },
  };
};

export const listCharacters = async (_userId: string) => {
  const data = await api.get('/api/characters');

  return (data || []).map((character: any) => ({
    ...character,
    style: character.character_styles?.name || character.style_name || 'Unknown',
  }));
};

export const deleteCharacter = async (characterId: string) => {
  await api.delete(`/api/characters/${characterId}`);
};

export const updateCharacterName = async (characterId: string, name: string) => {
  return await api.patch(`/api/characters/${characterId}`, { name });
};

// Upload character source image to Firebase Storage
export const uploadCharacterImage = async (userId: string, file: File): Promise<string> => {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const ext = file.name.split('.').pop() || 'jpg';
  const path = `characters/${userId}/${timestamp}.${ext}`;

  const storageRef = ref(storage, path);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
};
