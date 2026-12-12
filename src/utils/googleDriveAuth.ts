import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_DRIVE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

export const initDriveAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    cachedUser = user;
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleDriveSignIn = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Drive access token.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getDriveAccessToken = (): string | null => cachedAccessToken;

export const getDriveUser = (): User | null => cachedUser;

export const googleDriveLogout = async (): Promise<void> => {
  await auth.signOut();
  cachedAccessToken = null;
  cachedUser = null;
};

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  iconLink?: string;
  parents?: string[];
}

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export async function listDriveFiles(options: {
  accessToken: string;
  folderId?: string | null;
  searchQuery?: string;
  pageSize?: number;
}): Promise<DriveFileItem[]> {
  const { accessToken, folderId, searchQuery, pageSize = 100 } = options;
  const queryParts: string[] = ['trashed = false'];
  const trimmedSearch = searchQuery?.trim();
  if (trimmedSearch) {
    const escaped = trimmedSearch.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    queryParts.push(`name contains '${escaped}'`);
  } else if (folderId) {
    const escapedId = folderId.replace(/'/g, "\\'");
    queryParts.push(`'${escapedId}' in parents`);
  }

  const params = new URLSearchParams({
    q: queryParts.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime,iconLink,parents)',
    orderBy: 'folder,modifiedTime desc',
    pageSize: String(pageSize),
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(payload?.error?.message || `Google Drive request failed (${res.status}).`);
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return Array.isArray(data.files) ? data.files : [];
}

export async function downloadDriveFileAsFile(
  accessToken: string,
  item: DriveFileItem
): Promise<File> {
  const isGoogleDoc = item.mimeType === 'application/vnd.google-apps.document';
  const url = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}/export?mimeType=text/plain`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(item.id)}?alt=media&supportsAllDrives=true`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    throw new Error(`Could not download "${item.name}" (${res.status}).`);
  }

  const blob = await res.blob();
  return new File([blob], item.name, {
    type: isGoogleDoc ? 'text/plain' : item.mimeType || 'application/octet-stream',
  });
}

export async function uploadBlobToDrive(options: {
  accessToken: string;
  filename: string;
  blob: Blob;
  mimeType?: string;
  folderId?: string | null;
}): Promise<DriveFileItem> {
  const { accessToken, filename, blob, mimeType = 'application/octet-stream', folderId } = options;
  const metadata: Record<string, unknown> = {
    name: filename,
    mimeType,
  };
  if (folderId && folderId !== 'root') {
    metadata.parents = [folderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json; charset=UTF-8' })
  );
  form.append('file', blob, filename);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }
  );

  if (res.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please sign in again.');
  }
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(payload?.error?.message || `Upload failed (${res.status}).`);
  }

  return (await res.json()) as DriveFileItem;
}

export async function deleteDriveFiles(
  accessToken: string,
  fileIds: string[]
): Promise<void> {
  for (const id of fileIds) {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error('Google Drive session expired. Please sign in again.');
    }
    if (!res.ok && res.status !== 204) {
      const payload = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(payload?.error?.message || `Could not delete file (${res.status}).`);
    }
  }
}

export interface ImportedInboxFile {
  id: string;
  name: string;
  savedAs: string;
  bytes: number;
}

export async function importDriveFilesToWorkspace(
  accessToken: string,
  fileIds: string[]
): Promise<{ imported: ImportedInboxFile[]; errors: Array<{ id: string; error: string }> }> {
  const res = await fetch('/api/drive/import', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ fileIds }),
  });

  const payload = (await res.json().catch(() => null)) as {
    imported?: ImportedInboxFile[];
    errors?: Array<{ id: string; error: string }>;
    error?: string;
  } | null;

  if (!res.ok) {
    throw new Error(payload?.error || `Workspace import failed (${res.status}).`);
  }

  return {
    imported: payload?.imported ?? [],
    errors: payload?.errors ?? [],
  };
}

export async function listWorkspaceDriveInbox(): Promise<
  Array<{ name: string; bytes: number; modifiedAt: string }>
> {
  const res = await fetch('/api/drive/inbox');
  if (!res.ok) return [];
  const data = (await res.json().catch(() => null)) as {
    files?: Array<{ name: string; bytes: number; modifiedAt: string }>;
  } | null;
  return Array.isArray(data?.files) ? data.files : [];
}
