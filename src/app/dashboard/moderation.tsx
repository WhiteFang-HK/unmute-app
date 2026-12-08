// Moderation (US-M18-01): reports, posts to review, join requests, appeals and support, shared with the phone app.
import { DashPage } from '@/components/dash';
import { ModerationPanel } from '@/components/moderation-panel';

export default function DashboardModeration() {
  return (
    <DashPage title="Moderation" sub="Reports, posts to review, join requests, appeals and support. Every decision is recorded.">
      <ModerationPanel />
    </DashPage>
  );
}
