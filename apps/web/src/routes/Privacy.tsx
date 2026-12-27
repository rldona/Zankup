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
    updated: 'Last updated: 27 December 2026',
    intro:
      'Zankup is an open source app for your sports and health data. Someone runs this instance of it, the administrator, and other people can have an account by invitation. This page says what it keeps about each of them, what it uses it for and who can see it or receives any of it.',
    sections: [
      {
        title: 'What it keeps',
        items: [
          'Your account: e-mail, name, sign-in details and the profile you fill in (such as birth date, weight, height and the sports you do).',
          'Your activities, from Garmin, Google Health, a Strava export or the files you import: times, distance, heart rate, power, GPS route, photos and notes.',
          'Your health data, from Garmin, Google Health or Health Connect: sleep and its stages, resting heart rate, heart rate variability, blood oxygen, breathing rate and steps.',
          'The service keys you save (Garmin, Anthropic and Resend), used only for your own data.',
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
        title: 'Who can see it',
        text: 'Each person only sees their own data, in the app and in what they export. The administrator does not see other people’s data in the app either, only each person’s name and address, how many activities they have and how much space they take. But they manage the server, its database and its backups, so they could technically reach what is stored there: use this instance only if you trust them.',
      },
      {
        title: 'Who else receives data',
        text: 'Your data stays on the server of this instance, its hosting provider and its backups, except for these features:',
        items: [
          'AI features (summaries, the weekly report and the Coach), if they are set up: Anthropic receives figures from your activities and health, which can include sleep, heart rate variability, resting heart rate and steps from Google Health, and what you write to the Coach. Locations, routes, activity names, photos and profile details are not included.',
          'AI assistants you connect yourself: they can read those same figures until you revoke their access in Settings.',
          'Notifications, if you turn them on: they go through your browser’s push service, or Firebase (Google) in the Android app, and can include an activity’s name, distance and time.',
          'Maps: OpenFreeMap serves the background map, so it receives your IP address and the area you are looking at. Fonts can come from Google Fonts, which also receives your IP address.',
          'E-mail, if it is set up: Resend delivers sign-up codes, password recovery messages and alerts, and the Coach’s weekly report, which can include figures from your activities, sleep and recovery. You can turn the report off in Settings.',
          'Links you share: anyone with the link sees that activity until it expires or you revoke it. Your privacy zones are applied.',
        ],
      },
      {
        title: 'How it is protected',
        text: 'Sign-in uses a second step, a passkey or Google. The Google Health access that Zankup keeps to sync and the service keys you save are stored encrypted.',
      },
      {
        title: 'Keeping and deleting it',
        items: [
          'Your data is kept until you delete it.',
          'In Settings › Your data you can download all of it: the original files, your photos and everything else as JSON.',
          'In Settings › Account you can delete your account. Its data, original files, photos, exports and keys are removed at once and Google Health access is revoked. The original files are also removed from the backups when the next one is made; earlier copies of the database keep the rest until they expire.',
          'The administrator’s own account cannot be deleted from the app, since the instance runs with it.',
          'Settings › Health › Disconnect revokes Zankup’s access to Google Health and forgets it. You can also do it from your Google Account.',
          'Disconnecting does not delete what was already synced. In Settings › Health you can delete the sleep and daily figures of each source; each activity is deleted from its own page.',
          'When you delete a single activity, its original file stays on the server and in the backups until you delete the account; earlier copies of the database keep the rest until they expire.',
        ],
      },
      {
        title: 'Contact',
        text: 'For any question, or to have your account deleted if you cannot sign in, write to the administrator, the person who invited you. For Google Health, their address is on Google’s permission screen, when you select the name of the app.',
      },
    ],
    googlePolicy:
      'Zankup’s use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.',
    back: 'Go to Zankup',
  },
  es: {
    title: 'Política de privacidad',
    updated: 'Última actualización: 27 de diciembre de 2026',
    intro:
      'Zankup es una app de código abierto para tus datos de deporte y salud. Esta instancia la gestiona una persona, su administrador, y otras pueden tener cuenta por invitación. Esta página explica qué guarda de cada una, para qué lo usa y quién puede verlo o recibe algo.',
    sections: [
      {
        title: 'Qué guarda',
        items: [
          'Tu cuenta: correo, nombre, datos de acceso y el perfil que rellenes (como fecha de nacimiento, peso, altura y los deportes que practicas).',
          'Tus actividades, de Garmin, Google Health, una exportación de Strava o los archivos que importes: tiempos, distancia, frecuencia cardiaca, potencia, ruta GPS, fotos y notas.',
          'Tus datos de salud, de Garmin, Google Health o Health Connect: sueño y sus fases, frecuencia cardiaca en reposo, variabilidad de la frecuencia cardiaca, oxígeno en sangre, frecuencia respiratoria y pasos.',
          'Las claves de servicios que guardes (Garmin, Anthropic y Resend), que solo se usan con tus propios datos.',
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
        title: 'Quién puede verlos',
        text: 'Cada persona ve solo sus datos, en la app y en lo que exporta. El administrador tampoco ve en la app los datos de los demás, solo el nombre y el correo de cada persona, cuántas actividades tiene y cuánto espacio ocupa. Pero gestiona el servidor, su base de datos y sus copias de seguridad, así que técnicamente podría llegar a lo que hay guardado ahí: usa esta instancia solo si confías en esa persona.',
      },
      {
        title: 'Quién más recibe datos',
        text: 'Tus datos se quedan en el servidor de esta instancia, su proveedor de alojamiento y sus copias de seguridad, salvo en estas funciones:',
        items: [
          'Funciones de IA (resúmenes, informe semanal y Coach), si están configuradas: Anthropic recibe cifras de tus actividades y tu salud, que pueden incluir sueño, variabilidad de la frecuencia cardiaca, frecuencia en reposo y pasos de Google Health, y lo que escribas al Coach. No se incluyen ubicaciones, rutas, nombres de actividades, fotos ni datos del perfil.',
          'Asistentes de IA que conectes tú: pueden leer esas mismas cifras hasta que les retires el acceso en Ajustes.',
          'Notificaciones, si las activas: pasan por el servicio de tu navegador, o por Firebase (Google) en la app de Android, y pueden incluir el nombre, la distancia y el tiempo de una actividad.',
          'Mapas: OpenFreeMap sirve el mapa de fondo, así que recibe tu dirección IP y la zona que estás viendo. Las tipografías pueden venir de Google Fonts, que también recibe tu dirección IP.',
          'Correo, si está configurado: Resend entrega los códigos de registro, los mensajes de recuperación de contraseña, las alertas y el informe semanal del Coach, que puede incluir cifras de tus actividades, tu sueño y tu recuperación. Puedes desactivar el informe en Ajustes.',
          'Enlaces que compartas: quien tenga el enlace ve esa actividad hasta que caduque o lo revoques. Se aplican tus zonas de privacidad.',
        ],
      },
      {
        title: 'Cómo se protege',
        text: 'Para entrar hace falta un segundo paso, una passkey o Google. El acceso a Google Health que Zankup conserva para sincronizar y las claves de servicios que guardes se guardan cifrados.',
      },
      {
        title: 'Conservarlos y borrarlos',
        items: [
          'Tus datos se conservan hasta que los borres.',
          'En Ajustes › Tus datos puedes descargarlos todos: los archivos originales, tus fotos y lo demás en JSON.',
          'En Ajustes › Cuenta puedes borrar tu cuenta. Sus datos, archivos originales, fotos, exportaciones y claves se eliminan en el momento y se retira el acceso a Google Health. Los archivos originales se quitan también de las copias de seguridad al hacerse la siguiente; las copias anteriores de la base de datos conservan el resto hasta que caducan.',
          'La cuenta del administrador no se puede borrar desde la app, porque la instancia funciona con ella.',
          'Ajustes › Salud › Desconectar retira el acceso de Zankup a Google Health y lo olvida. También puedes hacerlo desde tu cuenta de Google.',
          'Desconectar no borra lo ya sincronizado. En Ajustes › Salud puedes borrar el sueño y las cifras diarias de cada fuente; cada actividad se borra desde su página.',
          'Al borrar una sola actividad, su archivo original sigue en el servidor y en las copias de seguridad hasta que borres la cuenta; las copias anteriores de la base de datos conservan el resto hasta que caducan.',
        ],
      },
      {
        title: 'Contacto',
        text: 'Para cualquier duda, o para que se borre tu cuenta si no puedes entrar, escribe al administrador, la persona que te invitó. En el caso de Google Health, su dirección está en la pantalla de permisos de Google, al pulsar el nombre de la app.',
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
