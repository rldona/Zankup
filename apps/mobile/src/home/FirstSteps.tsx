/**
 * What a new account still has to do (OS-810), at the top of Home; gone once everything required is done.
 * How activities arrive is explained on the web, as the Welcome.
 */
import { firstSteps, welcomeQuery, type FirstStep, type FirstStepPlace } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Linking } from 'react-native';

import { useApi } from '../auth';
import { Icon, type IconName } from '../Icon';
import { t } from '../i18n';
import { webOrigin } from '../links';
import { instanceUrl } from '../session';
import { useTheme } from '../theme';
import { Card, CardTitle, ListRow, MenuRow, Muted } from '../ui';

const PLACES: Record<Exclude<FirstStepPlace, 'activities'>, string> = {
  profile: '/profile',
  heart: '/settings/heart',
  health: '/settings/health',
  goals: '/objectives',
};

const ICONS: Record<FirstStep['key'], IconName> = {
  you: 'person',
  activity: 'directions_run',
  health: 'favorite',
  goal: 'flag',
};

const open = ({ place }: FirstStep) =>
  place === 'activities'
    ? void Linking.openURL(`${webOrigin(instanceUrl() ?? '')}/welcome?step=activities`)
    : router.push(PLACES[place] as never);

export function FirstSteps() {
  const c = useTheme();
  const { data, refetch } = useQuery({ ...welcomeQuery(useApi()), retry: false });
  const steps = data && firstSteps(data);
  const pending = !!steps;
  // What was just done on another screen shows ticked on coming back.
  useFocusEffect(
    useCallback(() => {
      if (pending) void refetch();
    }, [pending, refetch]),
  );
  if (!steps) return null;
  const count = t('first.count', { done: steps.filter((s) => s.done).length, total: steps.length });
  return (
    <Card>
      <CardTitle right={<Muted>{count}</Muted>}>{t('first.title')}</CardTitle>
      {steps.map((step, i) =>
        step.done ? (
          <ListRow key={step.key} title={t(`first.${step.key}`)} note={t('first.done')}>
            <Icon name="check" color={c.accent} size={22} />
          </ListRow>
        ) : (
          <MenuRow
            key={step.key}
            icon={<Icon name={ICONS[step.key]} color={c.fg} size={22} />}
            label={t(`first.${step.key}`)}
            note={
              (step.optional ? `${t('first.optional')} · ` : '') +
              t(step.coming ? 'first.coming' : `first.${step.key}.note`)
            }
            onPress={() => open(step)}
            last={i === steps.length - 1}
          />
        ),
      )}
      <Muted style={{ marginTop: 8 }}>{t('first.help')}</Muted>
    </Card>
  );
}
