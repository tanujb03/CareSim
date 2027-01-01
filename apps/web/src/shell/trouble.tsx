'use client';
import { control } from '@caresim/copilot';
import { Button } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import { CallFailed } from '../api/call.ts';
import { willPass } from '../api/data.ts';
import { useProblem } from '../language/problems.ts';

type TroubleProps = {
  title: string;
  /** What happened, or what to do. */
  children?: string | undefined;
  onTryAgain?: (() => void) | undefined;
  code?: string | undefined;
  home?: boolean;
};

/** A whole page that cannot be shown (screen "Errors"). */
function Trouble({ title, children, onTryAgain, code, home = false }: TroubleProps) {
  const t = useTranslations();
  return (
    <div className="empty px-4 pt-8" role="alert">
      <span className="clay empty-radio" />
      <h1 className="title">{title}</h1>
      {children && <p className="body">{children}</p>}
      {onTryAgain && (
        <Button control={control('trouble.tryAgain')} label={t('trouble.tryAgain')} onClick={onTryAgain} />
      )}
      {home && <Button control={control('trouble.home')} label={t('trouble.home')} href="/" />}
      {code && <p className="small soft">{t('trouble.code', { code })}</p>}
    </div>
  );
}

/** Why a page's data did not come. */
export function CannotLoad({ error, onTryAgain }: { error: unknown; onTryAgain: () => void }) {
  const t = useTranslations('trouble');
  const problem = useProblem();
  const code = error instanceof CallFailed ? error.code : 'INTERNAL';
  if (code === 'NOT_FOUND') return <NotFound />;
  if (willPass(error))
    return (
      <Trouble title={t('quiet')} onTryAgain={onTryAgain}>
        {problem(error)}
      </Trouble>
    );
  if (code !== 'INTERNAL') return <Trouble title={problem(error)} onTryAgain={onTryAgain} />;
  return <Broken code={error instanceof CallFailed ? error.requestId : undefined} onTryAgain={onTryAgain} />;
}

export function Broken({ code, onTryAgain }: { code?: string | undefined; onTryAgain: () => void }) {
  return <Trouble title={useTranslations('trouble')('broken')} code={code} onTryAgain={onTryAgain} />;
}
export function NotFound() {
  return <Trouble title={useTranslations('trouble')('notFound')} home />;
}
export function NotAllowed({
  belongsTo,
}: {
  belongsTo: 'Trainers' | 'Trainees' | 'Managers' | 'Studio' | 'Reviewers';
}) {
  return <Trouble title={useTranslations('trouble')(`notAllowed${belongsTo}`)} home />;
}
