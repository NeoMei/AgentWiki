import type { ReactNode } from 'react';
import { BrandMark } from '../../components/BrandMark';

export function SignInProgress({ children }: { children?: ReactNode }) {
  return <main className="sso-progress">
    <header><BrandMark />{children}</header>
    <div className="sso-placeholder" aria-hidden="true"><i /><i /><i /></div>
    <progress aria-label="AgentWiki" />
  </main>;
}
