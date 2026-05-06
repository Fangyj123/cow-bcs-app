export type UserRole = "admin" | "expert";

export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  expert_code: string | null;
  expert_order: number | null;
};

export type CowImageRow = {
  id: string;
  view_type: "left" | "right" | "top" | "rear_top";
  storage_path: string;
};

export type Cow = {
  id: string;
  ear_tag: string;
  display_name: string | null;
  breed: string | null;
  is_active: boolean;
  current_round: number;
  created_at: string;
  cow_images?: CowImageRow[];
};

export type ScoreSummaryRow = {
  cow_id: string;
  ear_tag: string;
  display_name: string | null;
  round_no: number;
  latest_scored_at: string | null;
  expert1_score: number | null;
  expert2_score: number | null;
  expert3_score: number | null;
  median_score: number | null;
  rounded_avg_score: number | null;
  is_disputed: boolean;
};