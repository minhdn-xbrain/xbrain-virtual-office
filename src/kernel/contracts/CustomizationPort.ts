import type { DeskId, EmployeeId } from '../types/actor';
import type { DeskLayout } from '../types/customization';

export interface CustomizationPort {
  getDeskLayout(actorId: EmployeeId, deskId: DeskId): DeskLayout | undefined;
}
