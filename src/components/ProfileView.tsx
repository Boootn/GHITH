import React, { useEffect, useState } from 'react';
import type { Language, UserProfile } from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { authFetch } from '../lib/firebase.ts';

interface MySubmission {
  id: number;
  participantCode: string;
  category: string;
  stateCode: string;
  locality: string | null;
  status: string;
  submittedAt: string | null;
}

interface ProfileViewProps {
  lang: Language;
  user: UserProfile;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ lang, user }) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';
  const [items, setItems] = useState<MySubmission[]>([]);

  useEffect(() => {
    authFetch('/api/my/responses')
      .then((r) => r.json())
      .then((data) => setItems(data.responses ?? []))
      .catch(() => setItems([]));
  }, [user.uid]);

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
        <p className="text-xs text-slate-500">{t.auth.profile}</p>
        <h2 className="text-xl font-bold text-slate-900">{user.displayName ?? user.email}</h2>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-mono">{user.email}</span>
          <span aria-hidden="true">·</span>
          <span>{t.auth.roles[user.role]}</span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-slate-900">
          {isRtl ? 'استجاباتي المرسلة' : 'My Submitted Responses'}
        </h3>
        {items.length === 0 ? (
          <p className="text-xs text-slate-500">
            {isRtl ? 'لم ترسل أي استبانة بعد.' : 'You have not submitted any surveys yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between text-xs">
                <div className="space-y-0.5">
                  <p className="font-mono font-semibold text-slate-900">{item.participantCode}</p>
                  <p className="text-slate-500">
                    {item.category} · {item.stateCode} {item.locality ? `· ${item.locality}` : ''}
                  </p>
                </div>
                <span className="text-slate-700">{item.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
