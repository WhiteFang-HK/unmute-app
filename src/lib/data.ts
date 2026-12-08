import { supabase } from './supabase';
import { must } from './use-load';

export type GroupRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  access: 'open' | 'restricted';
  my_status: 'approved' | 'pending' | null;
  members: number;
};

/** Every group with its member count and my status. Member lists stay private (US-SEC-01). */
export async function loadGroups(_uid?: string): Promise<GroupRow[]> {
  return must(await supabase.rpc('group_directory')) as GroupRow[];
}

export type Convo = {
  id: string;
  kind: 'friend' | 'dating' | 'group' | 'pro';
  title: string;
  other_id: string | null;
  last_body: string | null;
  last_at: string;
  unread: boolean;
  muted?: boolean;
};
