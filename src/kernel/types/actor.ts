export type EmployeeId = string;
export type ItemId = string;
export type DeskId = string;
export type Currency = 'OC';

export type SystemRole =
  | 'guest'
  | 'employee'
  | 'admin'
  | 'moderator'
  | 'event_manager'
  | 'hr_manager'
  | (string & {});

export type CommunityRole = 'owner' | 'officer' | 'member';

export interface ActorContext {
  actorId: EmployeeId;
  role: SystemRole;
}
