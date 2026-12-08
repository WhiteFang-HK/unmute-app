// Staff moderation on the phone; the same panel appears in the web dashboard.
import { ModerationPanel } from '@/components/moderation-panel';
import { Header, Screen } from '@/components/ui';

export default function Admin() {
  return (
    <Screen>
      <Header title="Moderation" eyebrow="Staff only" />
      <ModerationPanel />
    </Screen>
  );
}
