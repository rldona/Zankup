import { gearQuery, SPORTS, type GearOut } from '@zankup/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';

import { api } from '../api';
import { Modal } from '../detail/Tools';
import '../home/home.css';
import { locale, t } from '../i18n';
import { gearLeft, gearModel } from '../you/gear';
import '../you/gear.css';
import { useWhole } from '../you/whole';

const date = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });

/** From here on, what is left is worth saying at the top. */
const NEARLY = 0.9;

/** The line under the title: what is past its limit, else what is about to be, else that all is well. */
function status(used: GearOut[], whole: (metres: number) => string): string | null {
  const over = used.filter((g) => g.over_limit);
  if (over.length > 1) return t('gear.statusOver', { count: over.length });
  if (over[0]) return `${t('today.gearOver', { name: over[0].name })}.`;
  const share = (g: GearOut) => (g.limit_m ? g.distance_m / g.limit_m : 0);
  const limited = used.filter((g) => g.limit_m).sort((a, b) => share(b) - share(a));
  const [next] = limited;
  if (!next) return null;
  return share(next) >= NEARLY
    ? t('gear.statusNearly', { name: next.name, left: whole((next.limit_m ?? 0) - next.distance_m) })
    : t('gear.statusFine');
}

/** Shoes and bikes (OS-410) with their mileage against its limit: those in use, then the retired. */
export function Gear() {
  const gear = useQuery(gearQuery(api));
  const whole = useWhole();
  const [editing, setEditing] = useState<GearOut | 'new' | null>(null);
  const list = gear.data ?? [];
  // The habitual ones first (OS-910).
  const used = list.filter((g) => !g.retired).sort((a, b) => Number(b.habitual) - Number(a.habitual));
  const retired = list.filter((g) => g.retired);
  const lead = status(used, whole);
  return (
    <>
      <div className="todaypage gearpage">
        <div className="wrap">
          <header className="geartop">
            <div>
              <h1>{t('gear.title')}</h1>
              {lead && <p>{lead}</p>}
            </div>
            <button type="button" className="primary" onClick={() => setEditing('new')}>
              {t('gear.add')}
            </button>
          </header>
          {gear.data && list.length === 0 && <p className="soft">{t('gear.empty')}</p>}
          {used.length > 0 && (
            <section>
              <h2>{t('gear.inUse')}</h2>
              <GearList items={used} onEdit={setEditing} />
            </section>
          )}
          {retired.length > 0 && (
            <section className="gearretired">
              <h2>{t('gear.retiredTitle')}</h2>
              <GearList items={retired} onEdit={setEditing} />
            </section>
          )}
          {gear.data && <p className="soft gearhelp">{t('gear.help')}</p>}
        </div>
      </div>
      {editing && (
        <Modal title={editing === 'new' ? t('gear.add') : editing.name} onClose={() => setEditing(null)}>
          <GearForm gear={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
    </>
  );
}

function GearList({ items, onEdit }: { items: GearOut[]; onEdit: (gear: GearOut) => void }) {
  const whole = useWhole();
  return (
    <ul className="gearlist">
      {items.map((g) => {
        const share = g.limit_m ? Math.min(1, g.distance_m / g.limit_m) : null;
        const model = gearModel(g);
        return (
          <li key={g.id} className={g.over_limit && !g.retired ? 'over' : undefined}>
            <div className="gearname">
              <h3>
                {g.name}
                {g.habitual && !g.retired && <span className="badge good">{t('gear.habitual')}</span>}
              </h3>
              <button
                type="button"
                className="link"
                aria-label={t('gear.edit', { name: g.name })}
                onClick={() => onEdit(g)}
              >
                {t('activity.edit')}
              </button>
              <p className="soft">
                {t(`gear.kind.${g.kind as 'shoe' | 'bike' | 'other'}`)}
                {model && `, ${model}`}
              </p>
            </div>
            <p className="gearkm">
              <b>{whole(g.distance_m)}</b>
              {/* A pair already put away has nothing left to warn about. */}
              {!g.retired && g.limit_m && <span>{gearLeft(g, whole)}</span>}
            </p>
            {!g.retired && share != null && (
              <div
                className="todaybar"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(share * 100)}
                aria-label={t('gear.mileage')}
              >
                <i style={{ width: `${share * 100}%` }} />
              </div>
            )}
            <p className="soft">
              {[
                t('gear.activities', { count: g.activities }),
                g.last_used && t('gear.lastUsed', { date: date(g.last_used) }),
                !g.retired &&
                  g.sports.length > 0 &&
                  t('gear.defaultFor', {
                    sports: g.sports.map((s) => t(`sport.${s as 'run'}`)).join(', '),
                  }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function GearForm({ gear, onDone }: { gear: GearOut | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(gear?.name ?? '');
  const [kind, setKind] = useState(gear?.kind ?? 'shoe');
  const [brand, setBrand] = useState(gear?.brand ?? '');
  const [model, setModel] = useState(gear?.model ?? '');
  const [sports, setSports] = useState<string[]>(gear?.sports ?? []);
  const [habitual, setHabitual] = useState(gear?.habitual ?? false);
  const [initial, setInitial] = useState(gear ? String(Math.round(gear.initial_m / 1000)) : '0');
  const [limit, setLimit] = useState(
    gear?.limit_m ? String(Math.round(gear.limit_m / 1000)) : gear ? '' : '800',
  );
  const save = useMutation({
    mutationFn: async (extra: { retired?: boolean; remove?: boolean } = {}) => {
      if (gear && extra.remove) {
        await api.DELETE('/api/gear/{gear_id}', { params: { path: { gear_id: gear.id } } });
        return;
      }
      const body = {
        name: name.trim(),
        kind: kind as 'shoe' | 'bike' | 'other',
        brand: brand.trim() || null,
        model: model.trim() || null,
        sports: sports as ('run' | 'ride')[],
        initial_m: Number(initial || 0) * 1000,
        limit_m: limit.trim() ? Number(limit) * 1000 : null,
        habitual,
      };
      const { error } = gear
        ? await api.PATCH('/api/gear/{gear_id}', {
            params: { path: { gear_id: gear.id } },
            body: { ...body, ...(extra.retired != null ? { retired: extra.retired } : {}) },
          })
        : await api.POST('/api/gear', { body });
      if (error) throw new Error((error as { detail?: string }).detail ?? 'error');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: gearQuery(api).queryKey });
      onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({});
  };
  return (
    <form className="stack gearform" onSubmit={submit}>
      <div className="fields">
        <label className="field">
          <b>{t('activity.name')}</b>
          <input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <b>{t('gear.kindLabel')}</b>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="shoe">{t('gear.kind.shoe')}</option>
            <option value="bike">{t('gear.kind.bike')}</option>
            <option value="other">{t('gear.kind.other')}</option>
          </select>
        </label>
        <label className="field">
          <b>{t('gear.brand')}</b>
          <input maxLength={120} value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
        <label className="field">
          <b>{t('gear.model')}</b>
          <input maxLength={120} value={model} onChange={(e) => setModel(e.target.value)} />
        </label>
        <label className="field">
          <b>{t('gear.initial')}</b>
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={initial}
            onChange={(e) => setInitial(e.target.value)}
          />
        </label>
        <label className="field">
          <b>{t('gear.limit')}</b>
          <input
            type="number"
            min={0}
            inputMode="numeric"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
          />
        </label>
      </div>
      <fieldset className="checks">
        <legend>{t('gear.defaultSports')}</legend>
        {SPORTS.filter((s) => s !== 'other').map((s) => (
          <label key={s} className="check">
            <input
              type="checkbox"
              checked={sports.includes(s)}
              onChange={(e) => setSports(e.target.checked ? [...sports, s] : sports.filter((x) => x !== s))}
            />
            {t(`sport.${s}`)}
          </label>
        ))}
      </fieldset>
      <label className="check habitualcheck">
        <input type="checkbox" checked={habitual} onChange={(e) => setHabitual(e.target.checked)} />
        <span>
          <b>{t('gear.habitual')}</b>
          <small className="note">{t('gear.habitualHelp')}</small>
        </span>
      </label>
      <div className="actions">
        <button type="submit" className="primary" disabled={save.isPending}>
          {t('settings.save')}
        </button>
        {gear && (
          <button type="button" onClick={() => save.mutate({ retired: !gear.retired })}>
            {gear.retired ? t('gear.unretire') : t('gear.retire')}
          </button>
        )}
        {gear && (
          <button
            type="button"
            onClick={() => window.confirm(t('gear.deleteConfirm')) && save.mutate({ remove: true })}
          >
            {t('gear.delete')}
          </button>
        )}
        <button type="button" className="link" onClick={onDone}>
          {t('common.cancel')}
        </button>
        {save.isError && (
          <span className="note" role="alert">
            {save.error.message}
          </span>
        )}
      </div>
    </form>
  );
}
