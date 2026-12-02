import type { ReactNode } from 'react';
import { BrandMark } from '../../components/BrandMark';

export function SignInProgress({ children }: { children?: ReactNode }) {
  return <main className="sso-progress">
    <BrandMark size={40} />
    <progress aria-label="AgentWiki" />
    {children}
  </main>;
}
