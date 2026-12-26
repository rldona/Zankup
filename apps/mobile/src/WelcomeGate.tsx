/**
 * The Welcome (OS-808) for a new account that signs in here before finishing it. Accounts are opened on
 * the web, and so is the Welcome: this says so, opens it and lets the person in once it is done.
 */
import { meQuery } from '@zankup/core';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, View } from 'react-native';

import { useAuth } from './auth';
import { t } from './i18n';
import { webOrigin } from './links';
import { instanceUrl } from './session';
import { Button, Card, Heading, Muted, Screen } from './ui';
import { Wordmark } from './Wordmark';

export function WelcomeGate({ children }: { children: ReactNode }) {
  const { api, signOut } = useAuth();
  const me = useQuery(meQuery(api));
  const pending = me.data?.welcomed === false;
  const { refetch } = me;
  const [notYet, setNotYet] = useState(false);

  // Back from the browser: it may be finished.
  useEffect(() => {
    if (!pending) return;
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => listener.remove();
  }, [pending, refetch]);

  if (!pending) return children;
  const check = async () => {
    const { data } = await refetch();
    setNotYet(data?.welcomed === false);
  };
  return (
    <Screen>
      <Wordmark />
      <Card>
        <Heading first>{t('welcome.title')}</Heading>
        <Muted>{t('welcome.app.help')}</Muted>
        <View style={{ gap: 10, marginTop: 14 }}>
          <Button primary onPress={() => void Linking.openURL(`${webOrigin(instanceUrl() ?? '')}/welcome`)}>
            {t('welcome.app.open')}
          </Button>
          <Button disabled={me.isFetching} onPress={() => void check()}>
            {t('welcome.app.done')}
          </Button>
          {notYet && <Muted accessibilityRole="alert">{t('welcome.app.notYet')}</Muted>}
        </View>
      </Card>
      <Button onPress={() => void signOut()}>{t('nav.signOut')}</Button>
    </Screen>
  );
}
