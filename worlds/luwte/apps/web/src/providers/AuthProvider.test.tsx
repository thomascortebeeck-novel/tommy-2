import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User as FirebaseUser } from 'firebase/auth';

type AuthCallback = (user: FirebaseUser | null) => void;

const onAuthStateChanged = vi.fn<(auth: unknown, callback: AuthCallback) => () => void>();
const requestPersistentStorage = vi.fn().mockResolvedValue(true);

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (auth: unknown, callback: AuthCallback) => onAuthStateChanged(auth, callback),
}));

vi.mock('../firebase/client', () => ({ auth: {} }));

vi.mock('../storagePersistence', () => ({
  requestPersistentStorage: () => requestPersistentStorage(),
}));

import { AuthProvider, useAuth } from './AuthProvider';

function StatusProbe() {
  const { status } = useAuth();
  return <p data-testid="status">{status}</p>;
}

let emit: AuthCallback = () => {};

beforeEach(() => {
  requestPersistentStorage.mockClear();
  onAuthStateChanged.mockReset();
  onAuthStateChanged.mockImplementation((_auth, callback) => {
    emit = callback;
    return () => {};
  });
});

describe('AuthProvider and storage persistence', () => {
  it('asks the browser to persist storage once somebody is actually signed in', async () => {
    render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>,
    );
    expect(requestPersistentStorage).not.toHaveBeenCalled();

    await act(async () => {
      emit({ uid: 'uid-jonas' } as FirebaseUser);
    });

    expect(screen.getByTestId('status')).toHaveTextContent('signed-in');
    expect(requestPersistentStorage).toHaveBeenCalledTimes(1);
  });

  it('does not ask when the account signs out — nothing local is worth protecting yet', async () => {
    render(
      <AuthProvider>
        <StatusProbe />
      </AuthProvider>,
    );

    await act(async () => {
      emit(null);
    });

    expect(screen.getByTestId('status')).toHaveTextContent('signed-out');
    expect(requestPersistentStorage).not.toHaveBeenCalled();
  });
});
