import { NotificationsScreenView } from '../../components/notifications-screen-view';

export default function NotificationsScreen() {
  return (
    <NotificationsScreenView
      title="Notifications"
      subtitle="Realtime updates about roadside requests"
      emptyMessage="No notifications yet. You're all caught up!"
    />
  );
}
