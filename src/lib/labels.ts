import type { AccessRole } from "./types";

export const ROLE_LABELS: Record<AccessRole, string> = {
  owner: "Owner",
  editor: "Can edit",
  viewer: "Can view",
};
