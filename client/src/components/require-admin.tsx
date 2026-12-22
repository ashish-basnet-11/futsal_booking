import type { ReactNode } from 'react';

import { RequireLogin } from '@/components/require-login';
import { Txt } from '@/components/txt';

/** Only decides what to show. The API checks for itself that the user is an admin. */
export function RequireAdmin({ children }: { children: ReactNode }) {
  return (
    <RequireLogin reason="Log in to review futsals.">
      {(user) => (user.isAdmin ? children : <Txt>This page is only for admins.</Txt>)}
    </RequireLogin>
  );
}
