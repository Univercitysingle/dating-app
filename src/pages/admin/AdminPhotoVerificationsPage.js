import React, { useEffect, useRef, useState } from 'react';
import apiClient from '../../api/apiClient';

const photoUrl = photo => typeof photo === 'string' ? photo : photo?.url || '';

const AdminPhotoVerificationsPage = () => {
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const requestSequence = useRef(0);

  const load = async ({ silent = false } = {}) => {
    const requestId = ++requestSequence.current;
    if (!silent) setLoading(true);
    setError('');
    try {
      const response = await apiClient.get('/admin/photo-verifications');
      if (requestId !== requestSequence.current) return;
      const records = Array.isArray(response) ? response : Array.isArray(response?.items) ? response.items : null;
      if (!records) throw new Error('The verification API returned an unexpected response.');
      setItems(records);
    } catch (err) {
      if (requestId === requestSequence.current) setError(err.message || 'Could not load verification queue. Superadmin access is required.');
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
    return () => { requestSequence.current += 1; };
  }, []);

  const openEvidence = async item => {
    setError('');
    setBusy(true);
    try {
      const evidence = await apiClient.get('/admin/photo-verifications/' + item.id + '/evidence');
      setSelected({ ...evidence, automatedAssessment: item.automatedAssessment || null, videoUrl: 'data:' + evidence.mimeType + ';base64,' + evidence.videoBase64 });
    } catch (err) { setError(err.message || 'Could not load private evidence.'); }
    finally { setBusy(false); }
  };

  const review = async action => {
    if (!selected) return;
    if (action === 'reject' && reason.trim().length < 5) {
      setError('Enter a rejection reason of at least five characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await apiClient.post('/admin/photo-verifications/' + selected.id + '/action', { action, reason });
      setSelected(null);
      setReason('');
      await load();
    } catch (err) { setError(err.message || 'Review action failed.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Photo verification reviews</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600">Review consented selfie videos against profile photos. Face comparison is an untrusted browser-side signal only. A human reviewer must make the final decision. This workflow does not provide certified identity verification or spoof-resistant liveness detection.</p>
        </div>
        <button type="button" onClick={() => load()} disabled={loading} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60" aria-label="Refresh photo verification queue">
          {loading ? 'Loading…' : 'Refresh queue'}
        </button>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Pending review</p><p className="mt-1 text-2xl font-bold text-slate-900">{items.length}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Queue access</p><p className="mt-1 text-sm font-semibold text-emerald-700">Superadmin only</p></div>
      </div>
      {error && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-red-700">{error}</p>}
      {selected ? (
        <section className="rounded-xl border bg-white p-5 shadow-sm">
          <button type="button" onClick={() => setSelected(null)} className="mb-4 text-sm underline">Back to queue</button>
          <h2 className="text-lg font-semibold">{selected.user?.name || selected.uid}</h2>
          <p className="text-sm text-gray-600 mb-3">Challenge: {selected.challenge}</p>
          {selected.automatedAssessment?.status === 'client_assessed' ? (
            <div className="mb-4 rounded-lg border bg-slate-50 p-3 text-sm text-slate-700">
              <strong>Browser face comparison (untrusted advisory only)</strong>
              <p>Frames analyzed: {selected.automatedAssessment.framesAnalyzed}; frames with a detected face: {selected.automatedAssessment.framesWithFace}; profile photos compared: {selected.automatedAssessment.profilePhotosCompared}.</p>
              <p>Face distance: {selected.automatedAssessment.bestDistance == null ? 'Unavailable' : selected.automatedAssessment.bestDistance.toFixed(3)}. This value was generated on the user's device and can be manipulated. It is not an approval threshold, identity proof, or liveness result. Make the decision from the live video and profile photos.</p>
            </div>
          ) : <p className="mb-4 text-sm text-amber-700">Browser comparison unavailable or inconclusive. Complete the manual review using the video and profile photos.</p>}
          <video controls playsInline className="w-full max-w-xl rounded-lg bg-black" src={selected.videoUrl} />
          <h3 className="mt-5 mb-2 font-semibold">Profile photos</h3>
          <div className="flex flex-wrap gap-3">
            {(selected.user?.photos || []).map((photo, index) => photoUrl(photo) ? <img key={index} src={photoUrl(photo)} alt="User profile" className="h-32 w-28 rounded-lg object-cover" /> : null)}
          </div>
          <label className="mt-5 block text-sm font-medium">Review note / rejection reason</label>
          <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={3} className="mt-2 w-full rounded-lg border p-3" placeholder="Record the reason for your decision." />
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => review('approve')} className="rounded-lg bg-green-600 px-5 py-2 text-white disabled:opacity-50">Approve and verify</button>
            <button type="button" disabled={busy} onClick={() => review('reject')} className="rounded-lg bg-red-600 px-5 py-2 text-white disabled:opacity-50">Reject</button>
          </div>
        </section>
      ) : (
        <div className="space-y-3">
          {loading && items.length === 0 ? <div role="status" className="rounded-xl border bg-white p-6 text-sm text-slate-600">Loading verification requests…</div> : items.length ? items.map(item => (
            <article key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
              <div><strong>{item.user?.name || item.uid}</strong><p className="text-sm text-gray-500">Submitted {new Date(item.createdAt).toLocaleString()} · Challenge: {item.challenge} · Face assessment: {item.automatedAssessment?.status === 'client_assessed' ? 'browser advisory' : 'manual only'}</p></div>
              <button type="button" disabled={busy} onClick={() => openEvidence(item)} className="rounded-lg bg-gray-900 px-4 py-2 text-white disabled:opacity-50">Review private video</button>
            </article>
          )) : <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8"><div className="mx-auto max-w-2xl text-center"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-2xl text-indigo-600" aria-hidden="true">✓</div><h2 className="text-lg font-semibold text-slate-900">No requests waiting for review</h2><p className="mt-2 text-sm leading-6 text-slate-600">This queue shows only submitted requests with the <code>pending_review</code> status. Users appear here after recording and submitting a selfie video with consent. Simply opening the verification page or having a profile photo does not create a request.</p><div className="mt-5 rounded-lg bg-slate-50 p-4 text-left text-sm text-slate-600"><p className="font-semibold text-slate-800">If a user says they submitted a request, check:</p><ul className="mt-2 list-disc space-y-1 pl-5"><li>The submission returned HTTP 201 and a verification ID.</li><li>The staging Worker has the <code>VERIFICATION_ENCRYPTION_KEY</code> secret configured.</li><li>The user has at least one profile photo and completed the consent step.</li><li>The request has not already been reviewed, withdrawn, or expired. Evidence expires after seven days.</li></ul></div><button type="button" onClick={() => load()} disabled={loading} className="mt-5 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Check again</button></div></section>}
        </div>
      )}
    </div>
  );
};

export default AdminPhotoVerificationsPage;
