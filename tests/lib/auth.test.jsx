import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../../src/lib/firebase.js', () => ({
  auth: {},
  db: {},
}));

const onAuthStateChangedMock = vi.fn();
const getDocMock = vi.fn();
const docMock = vi.fn(() => ({ _ref: 'admins-doc' }));
const signOutMock = vi.fn();

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (...args) => onAuthStateChangedMock(...args),
  signInWithEmailAndPassword: vi.fn(),
  signOut: (...args) => signOutMock(...args),
  sendPasswordResetEmail: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  doc: (...args) => docMock(...args),
  getDoc: (...args) => getDocMock(...args),
}));

// useAuth keeps a module-level cache of the resolved state, so each test loads
// a fresh copy of the module; otherwise a later test starts already resolved.
let useAuth;

describe('useAuth', () => {
  beforeEach(async () => {
    onAuthStateChangedMock.mockReset();
    getDocMock.mockReset();
    docMock.mockClear();
    signOutMock.mockReset();
    vi.resetModules();
    ({ useAuth } = await import('../../src/lib/auth.js'));
  });

  it('returns user=null, isAdmin=false, loading=false when signed out', async () => {
    onAuthStateChangedMock.mockImplementation((_a, cb) => { cb(null); return () => {}; });
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.isAdmin).toBe(false);
  });

  it('returns isAdmin=true when admins/{lowercased email} exists', async () => {
    onAuthStateChangedMock.mockImplementation((_a, cb) => {
      cb({ uid: 'abc', email: ' Pastor@PCPGA.org ' });
      return () => {};
    });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({ role: 'owner' }) });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user.uid).toBe('abc');
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.role).toBe('owner');
    expect(result.current.isOwner).toBe(true);
    // The allowlist is keyed by the trimmed, lowercased email — not the uid.
    expect(docMock).toHaveBeenCalledWith({}, 'admins', 'pastor@pcpga.org');
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('defaults the role to admin when the allowlist entry has none', async () => {
    onAuthStateChangedMock.mockImplementation((_a, cb) => {
      cb({ uid: 'abc', email: 'pastor@pcpga.org' });
      return () => {};
    });
    getDocMock.mockResolvedValue({ exists: () => true, data: () => ({}) });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.role).toBe('admin');
    expect(result.current.isOwner).toBe(false);
  });

  it('returns isAdmin=false and signs out when the email is not on the allowlist', async () => {
    onAuthStateChangedMock.mockImplementation((_a, cb) => {
      cb({ uid: 'xyz', email: 'random@example.com' });
      return () => {};
    });
    getDocMock.mockResolvedValue({ exists: () => false });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user.uid).toBe('xyz');
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.role).toBeNull();
    await waitFor(() => expect(signOutMock).toHaveBeenCalledTimes(1));
  });

  it('treats a failed allowlist read as not an admin', async () => {
    onAuthStateChangedMock.mockImplementation((_a, cb) => {
      cb({ uid: 'abc', email: 'pastor@pcpga.org' });
      return () => {};
    });
    getDocMock.mockRejectedValue(new Error('permission-denied'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAdmin).toBe(false);
    expect(result.current.role).toBeNull();
    errorSpy.mockRestore();
  });
});
