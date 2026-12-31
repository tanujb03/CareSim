'use client';
import { control } from '@caresim/copilot';
import { Button, ChevronsDownIcon, Volume2Icon, VolumeXIcon, XIcon } from '@caresim/ui';
import { useTranslations } from 'use-intl';
import type { whoOf } from './scene.ts';

type TopControlsProps = {
  who: ReturnType<typeof whoOf>;
  onLeave: () => void;
  sound: boolean;
  onSound: () => void;
  /** They are at his level. */
  beside: boolean;
  onComeDown: () => void;
  onStandUp: () => void;
  /** While he thinks about an answer, only leaving is left: nothing else should draw the eye. */
  isThinking: boolean;
};

/** Above him: what is seldom needed. The edge below belongs to talking. */
export function TopControls(props: TopControlsProps) {
  const { who, onLeave, sound, onSound, beside, onComeDown, onStandUp, isThinking } = props;
  const t = useTranslations('practice');
  return (
    <div className="visit-top">
      <Button
        control={control('practice.leave')}
        kind="paper"
        icon={XIcon}
        iconOnly
        label={t('leave')}
        onClick={onLeave}
      />
      {!isThinking && (
        <div className="visit-top-right">
          <Button
            control={control('practice.sound')}
            kind="paper"
            icon={sound ? Volume2Icon : VolumeXIcon}
            iconOnly
            label={t(sound ? 'soundOn' : 'soundOff')}
            onClick={onSound}
          />
          {beside ? (
            <Button control={control('practice.standUp')} kind="paper" label={t('standUp')} onClick={onStandUp} />
          ) : (
            <Button
              control={control('practice.comeDown')}
              kind="paper"
              icon={ChevronsDownIcon}
              iconOnly
              label={t('comeDown', { who })}
              onClick={onComeDown}
            />
          )}
        </div>
      )}
    </div>
  );
}
