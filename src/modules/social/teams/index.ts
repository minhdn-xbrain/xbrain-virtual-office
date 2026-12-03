import type { CommunityRole, EmployeeId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface TeamMembership {
  teamId: string;
  employeeId: EmployeeId;
  role: CommunityRole;
}

export interface TeamGoal {
  teamId: string;
  goalId: string;
  progress: number;
  target: number;
}
