import type { MessageKey } from '@zankup/core';
import { useRef, useState, type DragEvent } from 'react';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';
import { ACCEPTED, megabytes, useUpload } from './data';
import { GARMIN_EXPORT, STRAVA_ACCOUNT } from './links';

const FROM = {
  strava: {
    name: 'Strava',
    title: 'import.from.strava',
    steps: ['welcome.strava.step1', 'welcome.strava.step2', 'welcome.strava.step3'],
    link: [STRAVA_ACCOUNT, 'welcome.strava.open'],
    note: 'import.from.stravaNote',
  },
  garmin: {
    name: 'Garmin Connect',
    title: 'import.from.garmin',
    steps: ['import.from.garminStep1', 'import.from.garminStep2', 'import.from.garminStep3'],
    link: [GARMIN_EXPORT, 'welcome.files.garminAll'],
    note: null,
  },
  files: {
    name: null,
    title: 'import.from.files',
    steps: ['welcome.files.garmin', 'welcome.files.strava', 'welcome.files.other'],
    link: null,
    note: null,
  },
} as const satisfies Record<
  string,
  {
    name: string | null;
    title: MessageKey;
    steps: readonly MessageKey[];
    link: readonly [string, MessageKey] | null;
    note: MessageKey | null;
  }
>;
type From = keyof typeof FROM;

/** Files from elsewhere: how to get them out of each place, and where to leave them. */
export function Bring() {
  const [from, setFrom] = useState<From>('strava');
  const place = FROM[from];
  // The files are three places to look in, not three steps.
  const List = from === 'files' ? 'ul' : 'ol';
  return (
    <section className="hero importband" aria-labelledby="bring">
      <div className="wrap">
        <div className="importhow">
          <h2 id="bring">{t('import.bring')}</h2>
          <div className="fitranges" role="group" aria-label={t('import.where')}>
            {(Object.keys(FROM) as From[]).map((k) => (
              <button key={k} type="button" aria-pressed={from === k} onClick={() => setFrom(k)}>
                {FROM[k].name ?? t('import.loose')}
              </button>
            ))}
          </div>
          <h3>{t(place.title)}</h3>
          <List>
            {place.steps.map((step) => (
              <li key={step}>{t(step)}</li>
            ))}
          </List>
          {place.link && (
            <p>
              <a href={place.link[0]} target="_blank" rel="noreferrer">
                {t(place.link[1])}
              </a>
            </p>
          )}
          {place.note && <p className="importnote">{t(place.note)}</p>}
        </div>
        <DropFiles />
      </div>
    </section>
  );
}

function DropFiles() {
  const input = useRef<HTMLInputElement>(null);
  const { upload, progress } = useUpload();
  const [over, setOver] = useState(false);
  const send = (list: FileList | null) => {
    const files = [...(list ?? [])];
    if (files.length && !upload.isPending) upload.mutate(files);
  };
  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    send(event.dataTransfer.files);
  };
  return (
    <div
      className={`dropfiles${over ? ' over' : ''}`}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={drop}
    >
      <MaterialIcon name="upload" />
      {progress ? (
        <div role="status">
          <p>
            {t('import.uploading', { name: progress.name })}
            <br />
            {megabytes(progress.sent)} / {megabytes(progress.size)}
          </p>
          <progress
            max={progress.size}
            value={progress.sent}
            aria-label={t('import.uploading', { name: progress.name })}
          />
        </div>
      ) : (
        <>
          <button
            type="button"
            className="primary"
            onClick={() => input.current?.click()}
            disabled={upload.isPending}
          >
            {t('import.choose')}
          </button>
          <p>{t('import.drop')}</p>
        </>
      )}
      {upload.isError && (
        <p className="dropfailed" role="alert">
          {t('import.uploadError')}
        </p>
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPTED}
        onChange={(event) => {
          send(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
