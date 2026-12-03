import { create } from 'zustand';
import type { OfficeWorldState } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createOfficeAdminActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectOfficeAdminClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface OfficeAdminState extends ReturnType<typeof createOfficeAdminActions> {
  guestAccessEnabled: boolean;
  announcementMessage: string;
  auditLogs: OfficeWorldState['auditLogs'];
}

export const useOfficeAdminStore = create<OfficeAdminState>(() => ({
  guestAccessEnabled: true,
  announcementMessage: '',
  auditLogs: [],

  ...createOfficeAdminActions(() => officeClient),
}));
