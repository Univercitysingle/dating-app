import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/apiClient';

const GROUPS = [
  { key: 'relationshipIntent', title: 'What are you looking for?', description: 'The kind of connection you are open to.', options: [['long_term', 'A long-term relationship'], ['casual_dating', 'Casual dating'], ['friendship', 'Friendship and social connection'], ['exploring', 'Exploring without a fixed expectation']] },
  { key: 'relationshipStyles', title: 'Relationship styles', description: 'Relationship structures you are comfortable exploring.', options: [['monogamy', 'Monogamy'], ['open_relationship', 'Open relationship'], ['ethical_non_monogamy', 'Ethical non-monogamy'], ['polyamory', 'Polyamory'], ['partner_inclusive', 'Partner-inclusive dating'], ['group_connection', 'Group connections']] },
  { key: 'desires', title: 'Desires and interests', description: 'A non-graphic catalogue of interests you may want to explore.', options: [['romantic_exploration', 'Romantic exploration'], ['adventure', 'Adventure and spontaneity'], ['roleplay', 'Roleplay and imagination'], ['sensory_experiences', 'Sensory experiences'], ['power_dynamics', 'Power dynamics'], ['kink_aware', 'Kink-aware exploration'], ['shared_fantasies', 'Sharing fantasies through conversation'], ['playful_experimentation', 'Playful experimentation']] },
  { key: 'curiosities', title: 'Curiosities', description: 'Things you are curious about. Curiosity does not mean consent or commitment.', options: [['new_experiences', 'Trying new experiences'], ['nontraditional_relationships', 'Non-traditional relationship structures'], ['group_social_experiences', 'Group social experiences'], ['partner_inclusive_dating', 'Partner-inclusive dating'], ['roleplay', 'Roleplay and imagination'], ['sensory_exploration', 'Sensory exploration']] },
  { key: 'boundaries', title: 'My boundaries', description: 'The things that help you feel comfortable, respected and safe.', options: [['no_unsolicited_explicit_media', 'No unsolicited explicit media'], ['discuss_before_escalating', 'Discuss boundaries before taking things further'], ['no_pressure', 'No pressure or assumptions'], ['privacy_first', 'Privacy comes first'], ['no_group_invitations', 'No group invitations'], ['no_partner_linking', 'No linked-partner requests']] }
];

const EMPTY_PREFERENCES = {
  consent: false,
  relationshipIntent: [],
  relationshipStyles: [],
  desires: [],
  curiosities: [],
  boundaries: [],
  visibility: { relationshipIntent: 'private', relationshipStyles: 'private', desires: 'private', curiosities: 'private', boundaries: 'private' }
};

const getAdultAge = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  if (now.getUTCMonth() < date.getUTCMonth() ||
      (now.getUTCMonth() === date.getUTCMonth() && now.getUTCDate() < date.getUTCDate())) age--;
  return age;
};

const DesiresDiscoveryPanel = ({ birthday }) => {
  const adultAge = getAdultAge(birthday);
  const ageEligible = adultAge !== null && adultAge >= 18;
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [requiresAgeVerification, setRequiresAgeVerification] = useState(false);

  const selectedCount = useMemo(
    () => GROUPS.reduce((total, group) => total + (preferences[group.key]?.length || 0), 0),
    [preferences]
  );

  useEffect(() => {
    if (!ageEligible) {
      setLoading(false);
      return undefined;
    }
    let active = true;
    apiClient.get('/users/me/desires')
      .then(data => {
        if (!active) return;
        const next = { ...EMPTY_PREFERENCES, ...(data || {}) };
        for (const group of GROUPS) {
          if (!Array.isArray(next[group.key])) next[group.key] = [];
        }
        next.visibility = { ...EMPTY_PREFERENCES.visibility, ...(data?.visibility || {}) };
        setPreferences(next);
        setConsent(next.consent === true);
      })
      .catch(loadError => {
        if (!active) return;
        const serverMessage = loadError?.data?.error || loadError?.data?.message;
        if (loadError?.status === 403) {
          setRequiresAgeVerification(String(serverMessage || '').includes('Complete adult age verification'));
          setError(serverMessage || 'This feature is unavailable for this account. Check that your profile has a valid adult date of birth and that your account is in good standing.');
        } else {
          setError(serverMessage || 'Desires & Discovery could not be loaded. Please try again.');
        }
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [ageEligible]);

  const toggleOption = (group, value) => {
    setPreferences(current => {
      const selected = new Set(current[group]);
      if (selected.has(value)) selected.delete(value);
      else selected.add(value);
      return { ...current, [group]: Array.from(selected) };
    });
    setMessage('');
    setError('');
  };

  const save = async () => {
    if (!consent) {
      setError('Please confirm your consent before saving these preferences.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        consent: true,
        relationshipIntent: preferences.relationshipIntent,
        relationshipStyles: preferences.relationshipStyles,
        desires: preferences.desires,
        curiosities: preferences.curiosities,
        boundaries: preferences.boundaries,
        visibility: {
          relationshipIntent: preferences.visibility?.relationshipIntent === 'public' ? 'public' : 'private',
          relationshipStyles: preferences.visibility?.relationshipStyles === 'public' ? 'public' : 'private'
        }
      };
      const saved = await apiClient.put('/users/me/desires', payload);
      const next = { ...EMPTY_PREFERENCES, ...saved };
      for (const group of GROUPS) if (!Array.isArray(next[group.key])) next[group.key] = [];
      next.visibility = { ...EMPTY_PREFERENCES.visibility, ...(saved?.visibility || {}) };
      setPreferences(next);
      setConsent(true);
      setMessage('Your preferences have been saved securely.');
    } catch (saveError) {
      setError(saveError?.data?.error || saveError?.message || 'Your preferences could not be saved. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete these preferences and withdraw your consent?')) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await apiClient.delete('/users/me/desires');
      setPreferences(EMPTY_PREFERENCES);
      setConsent(false);
      setMessage('Your preferences were deleted and consent was withdrawn.');
    } catch (deleteError) {
      setError(deleteError?.data?.error || deleteError?.data?.message || 'Your preferences could not be deleted. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!ageEligible) {
    return (
      <div className="desires-feedback" role="status">
        <strong>{adultAge === null ? 'Add your date of birth to continue' : 'This feature is for adults aged 18 or older'}</strong>
        <p>{adultAge === null
          ? 'Desires & Discovery is available after your date of birth is saved to your profile. Your date of birth is kept private.'
          : 'Desires & Discovery is not available for accounts under 18.'}</p>
        {adultAge === null && <Link to="/profile" className="inline-flex mt-2 font-semibold underline">Open profile to add your date of birth</Link>}
      </div>
    );
  }

  if (loading) return <div className="desires-loading" role="status"><span className="desires-loading-dot" />Loading your private preferences</div>;

  return (
    <div className="desires-panel">
      <div className="desires-intro">
        <div>
          <span className="desires-eyebrow">YOUR PREFERENCES</span>
          <p>Share what matters to you, at your own pace. Every selection is optional.</p>
        </div>
        <div className="desires-selection-count" aria-live="polite">
          <strong>{selectedCount}</strong><span>selected</span>
        </div>
      </div>

      <div className="desires-privacy-note">
        <span className="desires-privacy-icon" aria-hidden="true">⌑</span>
        <div><strong>Your privacy comes first</strong><p>Desires, curiosities and boundaries are always private. Relationship intent and relationship styles are private by default. You control whether those two categories appear on your profile. You can change visibility or withdraw consent at any time.</p></div>
      </div>

      <div className="desires-groups">
        {GROUPS.map((group, index) => {
          const selected = preferences[group.key] || [];
          const visibilityControlled = ['relationshipIntent', 'relationshipStyles'].includes(group.key);
          return (
            <fieldset key={group.key} aria-label={group.title} className="desires-group">
              <div className="desires-group-heading">
                <div className="desires-group-title-wrap">
                  <span className="desires-group-index">{String(index + 1).padStart(2, '0')}</span>
                  <div><div className="desires-group-title" role="heading" aria-level="3">{group.title}</div><p>{group.description}</p></div>
                </div>
                <div className="desires-group-meta">
                  <span className="desires-count">{selected.length} selected</span>
                  {visibilityControlled ? (
                    <label className="desires-visibility">
                      <span>Visibility</span>
                      <select aria-label={group.title + ' profile visibility'} value={preferences.visibility?.[group.key] === 'public' ? 'public' : 'private'} onChange={event => setPreferences(current => ({ ...current, visibility: { ...current.visibility, [group.key]: event.target.value } }))} disabled={saving}>
                        <option value="private">Private</option><option value="public">On profile</option>
                      </select>
                    </label>
                  ) : <span className="desires-private-label">Private</span>}
                </div>
              </div>
              <div className="desires-options">
                {group.options.map(([value, label]) => {
                  const checked = selected.includes(value);
                  return (
                    <label key={value} className={`desires-option ${checked ? 'is-selected' : ''}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleOption(group.key, value)} disabled={saving} />
                      <span className="desires-option-check" aria-hidden="true">{checked ? '✓' : '+'}</span>
                      <span>{label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>

      <label className="desires-consent">
        <input type="checkbox" checked={consent} onChange={event => { setConsent(event.target.checked); setError(''); }} disabled={saving} />
        <span><strong>Consent to save my preferences</strong><span>I understand these are sensitive personal preferences. I voluntarily agree to save them privately for future relationship discovery features. I can withdraw consent and delete this data at any time.</span></span>
      </label>

      {error && <div className="desires-feedback is-error" role="alert"><strong>We could not complete that action</strong><p>{error}</p>{requiresAgeVerification && <p>Add your date of birth in your profile to complete adult age verification. Your full date of birth is not shown publicly. <Link to="/profile">Open your profile</Link>, choose Edit Profile, then enter your date of birth under Details and save.</p>}</div>}
      {message && <div className="desires-feedback is-success" role="status">{message}</div>}

      <div className="desires-actions">
        <p>Your changes are not applied until you save.</p>
        <div>
          {preferences.consent && <button type="button" onClick={remove} disabled={saving} className="desires-delete-button">Delete preferences</button>}
          <button type="button" onClick={save} disabled={saving || !consent} className="desires-save-button">{saving ? 'Saving preferences…' : 'Save preferences'}</button>
        </div>
      </div>
    </div>
  );
};

export default DesiresDiscoveryPanel;
