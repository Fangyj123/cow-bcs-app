export type UserRole = "admin" | "expert";

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
};

export type Cow = {
  id: string;
  ear_tag: string;
  display_name: string | null;
  breed: string | null;
  is_active: boolean;
  created_at: string;
};

export type ScoreRow = {
  id: string;
  score: number;
  notes: string | null;
  created_at: string;
  cows: {
    ear_tag: string;
    display_name: string | null;
  } | null;
  profiles: {
    email: string | null;
    full_name: string | null;
  } | null;
};
