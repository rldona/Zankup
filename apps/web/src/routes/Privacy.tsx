import type { Locale } from '@zankup/core';
import { Link } from 'react-router';

import { locale, t } from '../i18n';
import { Wordmark } from '../Wordmark';

interface Policy {
  title: string;
  updated: string;
  intro: string;
  sections: { title: string; text?: string; items?: string[] }[];
  googlePolicy: string;
  back: string;
}

/**
 * The policy's text. It is kept here and not with the other messages because only this page, fetched
 * when opened, needs it. Change it (and its date) when what Zankup stores or sends changes.
 */
const POLICY: Record<Locale, Policy> = {
  en: {
    title: 'Privacy policy',
    updated: 'Last updated: 26 December 2026',
    intro:
      'Zankup is an open source app that each person runs on their own server for their own sports and health data. This page says what this instance keeps, what it uses it for and who else receives any of it.',
    sections: [
      {
        title: 'What it keeps',
        items: [
          'Your account: e-mail, name, sign-in details and the profile you fill in (such as birth date, weight and height).',
          'Your activities, from Garmin, Google Health, a Strava export or the files you import: times, distance, heart rate, power, GPS route, photos and notes.',
          'Your health data, from Garmin, Google Health or Health Connect: sleep and its stages, resting heart rate, heart rate variability, blood oxygen, breathing rate and steps.',
        ],
      },
      {
        title: 'Google Health',
        text: 'Only if you connect it, and only to read. Zankup never writes to Google Health. It asks for:',
        items: [
          'Sleep: your nights and their stages.',
          'Health metrics and measurements: resting heart rate, heart rate variability, blood oxygen and breathing rate, and which hours have heart rate data.',
          'Activity and fitness: your steps and exercises.',
          'Location: the GPS route of your exercises. Google also requires this permission to export the ones without a route.',
        ],
      },
      {
        title: 'What it is used for',
        text: 'To show you your activities and health, and to work out your statistics, fitness, records and estimates. It is not sold, not used for advertising or to assess credit, and not used to train AI models. There are no analytics or advertising trackers; the browser only keeps what the app needs to work, such as your session, your preferences and data for using it offline.',
      },
      {
        title: 'Who else receives data',
        text: 'Your data stays on the server of this instance, its hosting provider and its backups, except for these features:',
        items: [
          'AI features (summaries, the weekly report and the Coach), if they are set up: Anthropic receives figures from your activities and health, which can include sleep, heart rate variability, resting heart rate and steps from Google Health, and what you write to the Coach. Locations, routes, activity names, photos and profile details are not included.',
          'AI assistants you connect yourself: they can read those same figures until you revoke their access in Settings.',
          'Notifications, if you turn them on: they go through your browser’s push service, or Firebase (Google) in the Android app, and can include an activity’s name, distance and time.',
          'Maps: OpenFreeMap serves the background map, so it receives your IP address and the area you are looking at. Fonts can come from Google Fonts, which also receives your IP address.',
          'E-mail, if it is set up: Resend delivers sign-up codes, password recovery messages and alerts.',
          'Links you share: anyone with the link sees that activity until it expires or you revoke it. Your privacy zones are applied.',
        ],
      },
      {
        title: 'How it is protected',
        text: 'Sign-in uses a second step, a passkey or Google. The Google Health access that Zankup keeps to sync is stored encrypted.',
      },
      {
        title: 'Keeping and deleting it',
        items: [
          'Your data is kept until you delete it.',
          'Settings › Health › Disconnect revokes Zankup’s access to Google Health and forgets it. You can also do it from your Google Account.',
          'Disconnecting does not delete what was already synced. In Settings › Health you can delete the sleep and daily figures of each source; each activity is deleted from its own page.',
          'When you delete an activity, its original file stays on the server, and backups keep earlier copies until they expire. Whoever runs this instance can remove both.',
        ],
      },
      {
        title: 'Contact',
        text: 'For any question, or to have all your data deleted, write to whoever runs this instance. For Google Health, their address is on Google’s permission screen, when you select the name of the app.',
      },
    ],
    googlePolicy:
      'Zankup’s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
    back: 'Go to Zankup',
  },
  es: {
    title: 'Política de privacidad',
    updated: 'Última actualización: 26 de diciembre de 2026',
    intro:
      'Zankup es una app de código abierto que cada persona instala en su propio servidor para sus datos de deporte y salud. Esta página explica qué guarda esta instancia, para qué lo usa y quién más recibe algo.',
    sections: [
      {
        title: 'Qué guarda',
        items: [
          'Tu cuenta: correo, nombre, datos de acceso y el perfil que rellenes (como fecha de nacimiento, peso y altura).',
          'Tus actividades, de Garmin, Google Health, una exportación de Strava o los archivos que importes: tiempos, distancia, frecuencia cardiaca, potencia, ruta GPS, fotos y notas.',
          'Tus datos de salud, de Garmin, Google Health o Health Connect: sueño y sus fases, frecuencia cardiaca en reposo, variabilidad de la frecuencia cardiaca, oxígeno en sangre, frecuencia respiratoria y pasos.',
        ],
      },
      {
        title: 'Google Health',
        text: 'Solo si lo conectas, y solo para leer. Zankup nunca escribe en Google Health. Pide permiso para:',
        items: [
          'Sueño: tus noches y sus fases.',
          'Métricas y mediciones de salud: frecuencia cardiaca en reposo, variabilidad de la frecuencia cardiaca, oxígeno en sangre y frecuencia respiratoria, y en qué horas hay datos de pulso.',
          'Actividad y forma física: tus pasos y ejercicios.',
          'Ubicación: la ruta GPS de tus ejercicios. Google también exige este permiso para exportar los que no tienen ruta.',
        ],
      },
      {
        title: 'Para qué se usa',
        text: 'Para mostrarte tus actividades y tu salud, y calcular tus estadísticas, forma, récords y estimaciones. No se vende, no se usa para publicidad ni para evaluar créditos, y no se usa para entrenar modelos de IA. No hay analítica ni rastreadores publicitarios; el navegador solo guarda lo que la app necesita para funcionar, como tu sesión, tus preferencias y los datos para usarla sin conexión.',
      },
      {
        title: 'Quién más recibe datos',
        text: 'Tus datos se quedan en el servidor de esta instancia, su proveedor de alojamiento y sus copias de seguridad, salvo en estas funciones:',
        items: [
          'Funciones de IA (resúmenes, informe semanal y Coach), si están configuradas: Anthropic recibe cifras de tus actividades y tu salud, que pueden incluir sueño, variabilidad de la frecuencia cardiaca, frecuencia en reposo y pasos de Google Health, y lo que escribas al Coach. No se incluyen ubicaciones, rutas, nombres de actividades, fotos ni datos del perfil.',
          'Asistentes de IA que conectes tú: pueden leer esas mismas cifras hasta que les retires el acceso en Ajustes.',
          'Notificaciones, si las activas: pasan por el servicio de tu navegador, o por Firebase (Google) en la app de Android, y pueden incluir el nombre, la distancia y el tiempo de una actividad.',
          'Mapas: OpenFreeMap sirve el mapa de fondo, así que recibe tu dirección IP y la zona que estás viendo. Las tipografías pueden venir de Google Fonts, que también recibe tu dirección IP.',
          'Correo, si está configurado: Resend entrega los códigos de registro, los mensajes de recuperación de contraseña y las alertas.',
          'Enlaces que compartas: quien tenga el enlace ve esa actividad hasta que caduque o lo revoques. Se aplican tus zonas de privacidad.',
        ],
      },
      {
        title: 'Cómo se protege',
        text: 'Para entrar hace falta un segundo paso, una passkey o Google. El acceso a Google Health que Zankup conserva para sincronizar se guarda cifrado.',
      },
      {
        title: 'Conservarlos y borrarlos',
        items: [
          'Tus datos se conservan hasta que los borres.',
          'Ajustes › Salud › Desconectar retira el acceso de Zankup a Google Health y lo olvida. También puedes hacerlo desde tu cuenta de Google.',
          'Desconectar no borra lo ya sincronizado. En Ajustes › Salud puedes borrar el sueño y las cifras diarias de cada fuente; cada actividad se borra desde su página.',
          'Al borrar una actividad, su archivo original sigue en el servidor, y las copias de seguridad conservan versiones anteriores hasta que caducan. Quien gestiona esta instancia puede eliminar ambos.',
        ],
      },
      {
        title: 'Contacto',
        text: 'Para cualquier duda, o para que se borren todos tus datos, escribe a quien gestiona esta instancia. En el caso de Google Health, su dirección está en la pantalla de permisos de Google, al pulsar el nombre de la app.',
      },
    ],
    googlePolicy:
      'El uso y la transferencia que hace Zankup de la información recibida de las API de Google cumplen la Política de Datos de Usuario de los Servicios de las API de Google, incluidos los requisitos de uso limitado.',
    back: 'Ir a Zankup',
  },
};

/** The privacy policy: public, since Google links to it when asking for permission to read Google Health. */
export function Privacy() {
  const policy = POLICY[locale];
  return (
    <main className="legal">
      <Link to="/" aria-label={t('app.name')}>
        <Wordmark />
      </Link>
      <h1>{policy.title}</h1>
      <p className="note">{policy.updated}</p>
      <p>{policy.intro}</p>
      {policy.sections.map(({ title, text, items }) => (
        <section key={title}>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          {items && (
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p>
        <a href="https://developers.google.com/terms/api-services-user-data-policy">{policy.googlePolicy}</a>
      </p>
      <Link to="/">{policy.back}</Link>
    </main>
  );
}
