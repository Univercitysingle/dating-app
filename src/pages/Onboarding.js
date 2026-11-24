import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import apiClient from '../api/apiClient';
import { getUserFriendlyError } from '../utils/apiErrors';
import PhotoUploader from '../components/PhotoUploader';
import { resolvePhotoUrl, resolveWorkerPhotoUrl, PLACEHOLDER_IMAGE } from '../utils/media';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { subYears } from 'date-fns';
import countryCallingCodes from '../data/countryCallingCodes.json';
import { captureAnalyticsEvent } from '../analytics/posthog';

const steps = [
  { title: 'The basics', subtitle: 'Start with a few details about you.' },
  { title: 'A photo says a lot', subtitle: 'Add a clear photo so people can recognise you.' },
  { title: 'A little more about you', subtitle: 'Share the details that help show your personality.' },
  { title: 'What brings you here?', subtitle: 'Tell people what kind of connection you have in mind.' },
  { title: 'One last thing', subtitle: 'Add a couple of details to complete your profile.' },
];

const personalityTypes = [
  ['ISTJ', 'The organised realist', 'Practical, responsible and methodical.'],
  ['ISFJ', 'The thoughtful supporter', 'Caring, dependable and attentive to others.'],
  ['INFJ', 'The insightful idealist', 'Reflective, values-driven and considerate.'],
  ['INTJ', 'The strategic thinker', 'Independent, analytical and future-focused.'],
  ['ISTP', 'The practical problem-solver', 'Adaptable, observant and hands-on.'],
  ['ISFP', 'The creative individualist', 'Gentle, flexible and guided by personal values.'],
  ['INFP', 'The imaginative idealist', 'Empathetic, curious and guided by strong values.'],
  ['INTP', 'The curious analyst', 'Questioning, logical and drawn to new ideas.'],
  ['ESTP', 'The energetic doer', 'Action-oriented, adaptable and direct.'],
  ['ESFP', 'The enthusiastic entertainer', 'Outgoing, spontaneous and enjoys sharing experiences.'],
  ['ENFP', 'The imaginative enthusiast', 'Expressive, curious and excited by possibilities.'],
  ['ENTP', 'The inventive challenger', 'Resourceful, quick-thinking and enjoys exploring ideas.'],
  ['ESTJ', 'The organised leader', 'Decisive, practical and comfortable creating structure.'],
  ['ESFJ', 'The warm connector', 'Sociable, supportive and attentive to group needs.'],
  ['ENFJ', 'The encouraging mentor', 'People-focused, expressive and motivated to help others grow.'],
  ['ENTJ', 'The confident strategist', 'Goal-oriented, decisive and focused on the bigger picture.'],
];

const inputClass = 'mt-2 block w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 shadow-sm outline-none transition focus:border-pink-400 focus:ring-4 focus:ring-pink-100';
const labelClass = 'block text-sm font-semibold text-gray-800';

const ChoiceCard = ({ id, selected, onClick, children }) => (
  <button
    type="button"
    id={id}
    onClick={onClick}
    aria-pressed={selected}
    className={`rounded-xl border px-4 py-3 text-left text-sm font-medium transition ${selected
      ? 'border-pink-500 bg-pink-50 text-pink-700 ring-2 ring-pink-100'
      : 'border-gray-200 bg-white text-gray-700 hover:border-pink-200 hover:bg-pink-50/40'}`}
  >
    {children}
  </button>
);

const Onboarding = () => {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const draftKey = `onboarding-draft:${user?.uid || user?._id || user?.id || 'session'}`;
  const [draftReady, setDraftReady] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState(null);
  const [gender, setGender] = useState('');
  const [preference, setPreference] = useState('everyone');
  const [personalityType, setPersonalityType] = useState('');
  const [photo, setPhoto] = useState(null);
  const [photoPreviewFailed, setPhotoPreviewFailed] = useState(false);
  const [photoPreviewFallback, setPhotoPreviewFallback] = useState(false);
  const [photoCleanupPending, setPhotoCleanupPending] = useState([]);
  const [location, setLocation] = useState(null);
  const [error, setError] = useState(null);
  const [selectedCountry, setSelectedCountry] = useState('AE');
  const [mobileNumber, setMobileNumber] = useState('');
  const [heightFeet, setHeightFeet] = useState('');
  const [heightInches, setHeightInches] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const countryCode = countryCallingCodes.find(item => item.iso2 === selectedCountry)?.code || '+971';
  const mobileDigits = mobileNumber.replace(/\D/g, '');
  const countryDigits = countryCode.replace(/\D/g, '');
  const isMobileNumberInvalid = mobileDigits.length < 6 || mobileDigits.length > 14 || countryDigits.length + mobileDigits.length > 15 || /^(\d)\1{5,}$/.test(mobileDigits);
  const isHeightFeetInvalid = !heightFeet || !Number.isInteger(Number(heightFeet)) || Number(heightFeet) < 3 || Number(heightFeet) > 8;
  const isHeightInchesInvalid = !heightInches || !Number.isInteger(Number(heightInches)) || Number(heightInches) < 0 || Number(heightInches) > 11;
  const normalizedCountrySearch = countrySearch.trim().toLowerCase();
  const matchingCountries = countryCallingCodes.filter(item => (
    `${item.country} ${item.iso2} ${item.code}`.toLowerCase().includes(normalizedCountrySearch)
  ));
  const filteredCountries = normalizedCountrySearch
    ? [...matchingCountries, ...countryCallingCodes.filter(item => item.iso2 === selectedCountry && !matchingCountries.some(match => match.iso2 === item.iso2))]
    : countryCallingCodes;
  const [education, setEducation] = useState('');
  const [relationshipGoals, setRelationshipGoals] = useState('');
  const [lookingFor, setLookingFor] = useState('');
  const [sexualOrientation, setSexualOrientation] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const onboardingStartedRef = useRef(false);

  useEffect(() => {
    if (onboardingStartedRef.current) return;
    onboardingStartedRef.current = true;
    captureAnalyticsEvent('onboarding_started');
  }, []);

  useEffect(() => {
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && draft.version === 1 && Date.now() - draft.savedAt < 12 * 60 * 60 * 1000) {
          setStep(Math.min(Math.max(Number(draft.step) || 0, 0), steps.length - 1));
          setName(draft.name || '');
          const restoredBirthday = draft.birthday ? new Date(draft.birthday) : null;
          setBirthday(restoredBirthday && !Number.isNaN(restoredBirthday.getTime()) ? restoredBirthday : null);
          setGender(draft.gender || '');
          setPreference(draft.preference || 'everyone');
          setPersonalityType(draft.personalityType || '');
          setPhoto(draft.photo || null);
          setPhotoCleanupPending(Array.isArray(draft.photoCleanupPending) ? draft.photoCleanupPending : []);
          setLocation(draft.location || null);
          setSelectedCountry(countryCallingCodes.some(item => item.iso2 === draft.selectedCountry) ? draft.selectedCountry : 'AE');
          setMobileNumber(draft.mobileNumber || '');
          setHeightFeet(draft.heightFeet || '');
          setHeightInches(draft.heightInches || '');
          setEducation(draft.education || '');
          setRelationshipGoals(draft.relationshipGoals || '');
          setLookingFor(draft.lookingFor || '');
          setSexualOrientation(draft.sexualOrientation || '');
        } else {
          window.sessionStorage.removeItem(draftKey);
        }
      }
    } catch {
      try { window.sessionStorage.removeItem(draftKey); } catch { /* Storage may be unavailable. */ }
    }
    setDraftReady(true);
  }, [draftKey]);

  useEffect(() => {
    if (!draftReady) return;
    try {
      window.sessionStorage.setItem(draftKey, JSON.stringify({
        version: 1, savedAt: Date.now(), step, name,
        birthday: birthday ? birthday.toISOString() : null,
        gender, preference, personalityType, photo, photoCleanupPending, location,
        selectedCountry, mobileNumber, heightFeet, heightInches,
        education, relationshipGoals, lookingFor, sexualOrientation,
      }));
    } catch { /* Continue if session storage is unavailable or full. */ }
  }, [draftReady, draftKey, step, name, birthday, gender, preference, personalityType, photo, photoCleanupPending, location, selectedCountry, mobileNumber, heightFeet, heightInches, education, relationshipGoals, lookingFor, sexualOrientation]);

  const focusInvalidField = () => {
    let target = null;
    if (step === 0) {
      target = !name.trim() ? 'name' : !birthday || birthday > subYears(new Date(), 18) ? 'birthday' : 'gender-Male';
    } else if (step === 1) {
      target = 'photo-upload';
    } else if (step === 2) {
      target = !personalityType ? 'personalityType' : 'education';
    } else if (step === 3) {
      target = !relationshipGoals ? 'relationshipGoals' : !lookingFor ? 'lookingFor-Relationship' : 'sexualOrientation';
    } else if (step === 4) {
      target = isMobileNumberInvalid ? 'mobileNumber' : isHeightFeetInvalid ? 'heightFeet' : 'heightInches';
    }
    if (target) window.requestAnimationFrame(() => document.getElementById(target)?.focus());
  };

  const validateStep = () => {
    if (step === 0) {
      if (!name.trim() || !birthday || !gender) return 'Please complete your name, birthday and gender.';
      if (birthday > subYears(new Date(), 18)) return 'You must be at least 18 to create an account.';
    }
    if (step === 1 && !photo) return 'Please upload a profile photo to continue.';
    if (step === 2 && (!personalityType || !education.trim())) return 'Please select your personality type and add your education.';
    if (step === 3) {
      if (!relationshipGoals || !lookingFor) return 'Please select your relationship goals and what you are looking for.';
      if (lookingFor === 'Casual (FWB)' && !sexualOrientation) return 'Please select your sexual orientation.';
    }
    if (step === 4) {
      if (isMobileNumberInvalid) return 'Enter a valid mobile number without the country code.';
      if (isHeightFeetInvalid || isHeightInchesInvalid) return 'Enter a valid height in whole feet and inches.';
    }
    return null;
  };

  const handleNext = () => {
    const validationError = validateStep();
    if (validationError) {
      setError(validationError);
      focusInvalidField();
      return;
    }
    setError(null);
    captureAnalyticsEvent('onboarding_step_completed', { step: step + 1 });
    setStep(current => Math.min(current + 1, steps.length - 1));
  };

  const handleBack = () => {
    setError(null);
    setStep(current => Math.max(current - 1, 0));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving) return;
    const validationError = validateStep();
    if (validationError) {
      setError(validationError);
      focusInvalidField();
      return;
    }
    setError(null);
    setIsSaving(true);

    if (photoCleanupPending.length) {
      const pending = [];
      for (const photoUrl of photoCleanupPending.filter(url => url !== photo)) {
        try {
          await apiClient.delete('/users/photos', { photoUrl });
        } catch (cleanupError) {
          if (cleanupError?.status !== 404) pending.push(photoUrl);
        }
      }
      setPhotoCleanupPending(pending);
    }

    const heightInCm = Math.round((Number(heightFeet) * 30.48) + (Number(heightInches) * 2.54));
    try {
      const updatedProfile = await apiClient.put('/users/me', {
        name: name.trim(),
        birthday,
        gender,
        preference,
        photos: [{ url: photo, order: 0 }],
        location,
        personalityType,
        ...(sexualOrientation ? { sexualOrientation } : {}),
        mobileNumber: `${countryCode}${mobileNumber.replace(/\D/g, '')}`,
        education: education.trim(),
        relationshipGoals,
        lifestyle: { lookingFor },
        badges: { height: heightInCm },
        isOnboardingComplete: true,
      });

      captureAnalyticsEvent('onboarding_completed');
      try { window.sessionStorage.removeItem(draftKey); } catch { /* Ignore unavailable storage. */ }
      if (typeof setUser === 'function') {
        setUser(prevUser => ({
          ...prevUser,
          ...updatedProfile,
          isOnboardingComplete: true,
        }));
        navigate('/discover');
      } else {
        console.error('AuthContext setUser is unavailable.', { user });
        window.location.href = '/discover';
      }
    } catch (err) {
      setError(getUserFriendlyError(err, 'We could not save your profile. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleLocation = () => {
    if (!navigator.geolocation) {
      setError('Location is not supported by this browser. You can skip this step.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      position => {
        setLocation({
          type: 'Point',
          coordinates: [position.coords.longitude, position.coords.latitude],
        });
        setError(null);
      },
      () => setError('We could not access your location. You can continue without it.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
  };

  return (
    <main className="auth-page flex min-h-screen items-center justify-center px-4 py-8 sm:py-12">
      <section className="auth-card onboarding-card w-full max-w-2xl overflow-hidden rounded-3xl">
        <div
          className="onboarding-progress-track h-1.5 w-full"
          role="progressbar"
          aria-label="Profile setup progress"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={step + 1}
          aria-valuetext={`Step ${step + 1} of ${steps.length}`}
        >
          <div className={`onboarding-progress-fill onboarding-progress-fill--step-${step + 1}`} />
        </div>

        <div className="p-6 sm:p-10">
          <div className="mb-8">
            <div className="mb-5 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-[0.18em] text-pink-600">Your profile</span>
              <span className="text-xs font-semibold text-gray-400">STEP {step + 1} OF {steps.length}</span>
            </div>
            <div className="mb-3 flex gap-1.5" aria-hidden="true">
              {steps.map((item, index) => (
                <span key={item.title} className={`h-1 flex-1 rounded-full ${index <= step ? 'bg-pink-500' : 'bg-gray-100'}`} />
              ))}
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{steps[step].title}</h1>
            <p className="mt-2 text-sm leading-6 text-gray-500">{steps[step].subtitle}</p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            {step === 0 && (
              <div className="space-y-5">
                <div>
                  <label className={labelClass} htmlFor="name">What should we call you?</label>
                  <input id="name" name="name" type="text" aria-invalid={!!error && step === 0 && !name.trim()} required maxLength={25} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} placeholder="Your first name" className={inputClass} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="birthday">When's your birthday?</label>
                  <DatePicker id="birthday" aria-invalid={!!error && step === 0 && (!birthday || birthday > subYears(new Date(), 18))} selected={birthday} onChange={setBirthday} maxDate={subYears(new Date(), 18)} minDate={subYears(new Date(), 100)} showYearDropdown yearDropdownItemNumber={100} scrollableYearDropdown dateFormat="dd MMMM yyyy" placeholderText="Select your date of birth" className={inputClass} wrapperClassName="block" />
                  <p className="mt-2 text-xs text-gray-400">You must be 18 or older to use Hart2Hart.</p>
                </div>
                <fieldset>
                  <legend className={labelClass}>How do you identify?</legend>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {['Male', 'Female', 'Other'].map(value => <ChoiceCard key={value} id={value === 'Male' ? 'gender-Male' : undefined} selected={gender === value} onClick={() => setGender(value)}>{value}</ChoiceCard>)}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className={labelClass}>Who would you like to see?</legend>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {[["everyone", "Everyone"], ["Female", "Women"], ["Male", "Men"]].map(([value, label]) => <ChoiceCard key={value} selected={preference === value} onClick={() => setPreference(value)}>{label}</ChoiceCard>)}
                  </div>
                  <p className="mt-2 text-xs text-gray-500">You can change this later in your Discover preferences.</p>
                </fieldset>
              </div>
            )}

            {step === 1 && (
              <div className="rounded-2xl border border-dashed border-pink-200 bg-pink-50/40 p-6 text-center sm:p-8">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white text-pink-500 shadow-sm">
                  <svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h2l1.2-1.5h4.6L15.5 5h2A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z"/><circle cx="12" cy="12" r="3.5"/></svg>
                </div>
                <h2 className="text-lg font-semibold text-gray-900">Choose your main profile photo</h2>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-gray-500">Use a recent, clear photo where people can see you. You can add more photos to your profile later.</p>
                {photo && (
                  <div className="mx-auto mt-5 max-w-[220px] overflow-hidden rounded-2xl border border-white bg-white p-2 shadow-sm">
                    <img
                      src={photoPreviewFailed ? PLACEHOLDER_IMAGE : photoPreviewFallback ? resolveWorkerPhotoUrl(photo) : resolvePhotoUrl(photo)}
                      alt="Your uploaded profile photo preview"
                      className="aspect-[4/5] w-full rounded-xl object-cover"
                      onError={() => {
                        if (!photoPreviewFallback && resolveWorkerPhotoUrl(photo)) {
                          setPhotoPreviewFallback(true);
                          return;
                        }
                        setPhotoPreviewFailed(true);
                      }}
                    />
                    <p className="mt-2 text-center text-xs font-medium text-gray-600">Main profile photo</p>
                  </div>
                )}
                <div className="mt-5 flex justify-center">
                  <PhotoUploader onUploadComplete={async response => {
                    const nextPhoto = response.fileUrl;
                    const previousPhoto = photo;
                    setPhoto(nextPhoto);
                    setPhotoPreviewFailed(false);
                    setPhotoPreviewFallback(false);

                    if (previousPhoto && previousPhoto !== nextPhoto) {
                      const candidates = [...new Set([...photoCleanupPending, previousPhoto])];
                      const pending = [];
                      for (const photoUrl of candidates) {
                        try {
                          await apiClient.delete('/users/photos', { photoUrl });
                        } catch (cleanupError) {
                          if (cleanupError?.status !== 404) pending.push(photoUrl);
                        }
                      }
                      setPhotoCleanupPending(pending);
                    }
                  }} />
                </div>
                {photo && <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-xs font-semibold text-green-700"><span className="h-2 w-2 rounded-full bg-green-500" /> Photo uploaded successfully</div>}
                {photoCleanupPending.length > 0 && (
                  <p className="mt-3 text-xs text-amber-700" role="status">
                    Your new photo is ready. We will retry removing the previous upload when you finish setup.
                  </p>
                )}
                <p className="mt-3 text-xs text-gray-400">Your photo is securely uploaded and previewed before you complete your profile.</p>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-5">
                <fieldset aria-invalid={!!error && step === 2 && !personalityType}>
                  <legend className={labelClass}>What's your personality type?</legend>
                  <p className="mt-1 text-sm leading-5 text-gray-500">
                    Choose the type that feels most like you. Each option includes a quick description.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Choose your Myers-Briggs personality type">
                    {personalityTypes.map(([type, title, description], index) => {
                      const selected = personalityType === type;
                      return (
                        <button
                          key={type}
                          type="button"
                          id={index === 0 ? 'personalityType' : `personality-type-${type}`}
                          aria-pressed={selected}
                          aria-invalid={!!error && step === 2 && !personalityType}
                          onClick={() => setPersonalityType(type)}
                          className={`min-h-[112px] rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-500 focus-visible:ring-offset-2 ${
                            selected
                              ? 'border-pink-500 bg-pink-50 shadow-sm'
                              : 'border-gray-200 bg-white hover:border-pink-300 hover:bg-pink-50/40'
                          }`}
                        >
                          <span className={`block text-base font-bold tracking-wide ${selected ? 'text-pink-700' : 'text-gray-900'}`}>{type}</span>
                          <span className="mt-1 block text-xs font-semibold leading-4 text-gray-800">{title}</span>
                          <span className="mt-1 block text-xs leading-4 text-gray-500">{description}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-3 text-xs leading-5 text-gray-400">
                    These descriptions are just a guide, not a label. You can change your personality type later.
                  </p>
                </fieldset>
                <div>
                  <label className={labelClass} htmlFor="education">What's your education?</label>
                  <input id="education" type="text" aria-invalid={!!error && step === 2 && !education.trim()} required value={education} onChange={e => setEducation(e.target.value)} placeholder="e.g. Bachelor's degree" className={inputClass} />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <fieldset>
                  <legend className={labelClass}>What kind of relationship are you hoping for?</legend>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    {['Long-term relationship', 'Long-term, open to short', 'Short-term, open to long', 'Short-term fun', 'New friends', 'Figuring it out'].map(value => <ChoiceCard key={value} id={value === 'Long-term relationship' ? 'relationshipGoals' : undefined} selected={relationshipGoals === value} onClick={() => setRelationshipGoals(value)}>{value}</ChoiceCard>)}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className={labelClass}>What are you looking for?</legend>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {['Relationship', 'Casual (FWB)', 'Friendship', "Don't know yet"].map(value => <ChoiceCard key={value} id={value === 'Relationship' ? 'lookingFor-Relationship' : undefined} selected={lookingFor === value} onClick={() => setLookingFor(value)}>{value}</ChoiceCard>)}
                  </div>
                </fieldset>
                {lookingFor === 'Casual (FWB)' && (
                  <div>
                    <label className={labelClass} htmlFor="sexualOrientation">Sexual orientation</label>
                    <select id="sexualOrientation" aria-invalid={!!error && step === 3 && !sexualOrientation} required value={sexualOrientation} onChange={e => setSexualOrientation(e.target.value)} className={inputClass}>
                      <option value="">Select an option</option>
                      {[
                        ['Straight / Heterosexual', 'Straight'],
                        ['Gay (Homosexual - Male)', 'Gay'],
                        ['Lesbian (Homosexual - Female)', 'Lesbian'],
                        ['Bisexual (Bi)', 'Bisexual'],
                        ['Pansexual', 'Pansexual'],
                        ['Asexual', 'Asexual'],
                        ['Queer', 'Queer'],
                        ['Prefer Not to Say', 'Prefer not to say'],
                      ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <label className={labelClass} htmlFor="mobileNumber">Mobile number</label>
                  <div className="relative mt-2">
                    <div className="flex min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm transition focus-within:border-pink-400 focus-within:ring-4 focus-within:ring-pink-100">
                      <button
                        type="button"
                        id="countryCode"
                        aria-label={`Choose country calling code. Selected: ${countryCallingCodes.find(item => item.iso2 === selectedCountry)?.country || 'United Arab Emirates'} ${countryCode}`}
                        aria-haspopup="listbox"
                        aria-expanded={countryPickerOpen}
                        onClick={() => {
                          setCountryPickerOpen(open => !open);
                          setCountrySearch('');
                        }}
                        className="flex shrink-0 items-center gap-2 border-r border-gray-200 px-3 py-3 text-sm font-semibold text-gray-800 transition hover:bg-gray-50 focus:outline-none"
                      >
                        <span className="text-lg leading-none" aria-hidden="true">{countryCallingCodes.find(item => item.iso2 === selectedCountry)?.flag || '🇦🇪'}</span>
                        <span>{countryCode}</span>
                        <svg viewBox="0 0 20 20" className={`h-4 w-4 text-gray-400 transition-transform ${countryPickerOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                      <input
                        id="mobileNumber"
                        name="mobileNumber"
                        type="tel"
                        aria-invalid={!!error && step === 4 && isMobileNumberInvalid}
                        inputMode="numeric"
                        autoComplete="tel-national"
                        required
                        value={mobileNumber}
                        onChange={e => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 14))}
                        maxLength={14}
                        placeholder="50 123 4567"
                        className="min-w-0 flex-1 border-0 bg-transparent px-4 py-3 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:ring-0"
                      />
                    </div>
                    {countryPickerOpen && (
                      <div className="absolute left-0 top-full z-30 mt-2 w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl">
                        <div className="border-b border-gray-100 p-3">
                          <label htmlFor="countrySearch" className="sr-only">Search countries or calling codes</label>
                          <div className="relative">
                            <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><circle cx="8.8" cy="8.8" r="5.8" /><path d="m13.2 13.2 4 4" strokeLinecap="round" /></svg>
                            <input
                              id="countrySearch"
                              type="search"
                              role="searchbox"
                              autoFocus
                              value={countrySearch}
                              onChange={e => setCountrySearch(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Escape') setCountryPickerOpen(false); }}
                              placeholder="Search country or calling code"
                              autoComplete="off"
                              className="block w-full rounded-lg border border-gray-200 bg-gray-50 py-2.5 pl-9 pr-3 text-sm text-gray-900 outline-none transition focus:border-pink-400 focus:bg-white focus:ring-2 focus:ring-pink-100"
                            />
                          </div>
                          <p className="mt-2 text-xs text-gray-400" aria-live="polite">
                            {normalizedCountrySearch
                              ? `${matchingCountries.length} matching countries and territories`
                              : `All ${countryCallingCodes.length} countries and territories`}
                          </p>
                        </div>
                        <div role="listbox" aria-label="Country calling codes" className="max-h-60 overflow-y-auto overscroll-contain p-1.5">
                          {filteredCountries.length ? filteredCountries.map(item => (
                            <button
                              key={item.iso2}
                              type="button"
                              role="option"
                              aria-selected={selectedCountry === item.iso2}
                              onClick={() => {
                                setSelectedCountry(item.iso2);
                                setCountrySearch('');
                                setCountryPickerOpen(false);
                              }}
                              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition hover:bg-pink-50 focus:bg-pink-50 focus:outline-none ${selectedCountry === item.iso2 ? 'bg-pink-50 text-pink-700' : 'text-gray-700'}`}
                            >
                              <span className="text-lg leading-none" aria-hidden="true">{item.flag}</span>
                              <span className="min-w-0 flex-1 truncate">{item.country}</span>
                              <span className="text-xs font-semibold tabular-nums text-gray-500">{item.code}</span>
                              {selectedCountry === item.iso2 && <svg viewBox="0 0 20 20" className="h-4 w-4 text-pink-600" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m4 10 4 4 8-8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
                            </button>
                          )) : (
                            <p className="px-3 py-8 text-center text-sm text-gray-500">No countries match that search.</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-gray-400">Choose your country code and enter your number without the prefix.</p>
                </div>
                <div>
                  <span className={labelClass}>Your height</span>
                  <div className="mt-2 grid grid-cols-2 gap-3">
                    <div><label htmlFor="heightFeet" className="text-xs text-gray-500">Feet</label><input id="heightFeet" type="number" aria-invalid={!!error && step === 4 && isHeightFeetInvalid} inputMode="numeric" step="1" min="3" max="8" value={heightFeet} onChange={e => setHeightFeet(e.target.value)} placeholder="5" className={inputClass} /></div>
                    <div><label htmlFor="heightInches" className="text-xs text-gray-500">Inches</label><input id="heightInches" type="number" aria-invalid={!!error && step === 4 && isHeightInchesInvalid} inputMode="numeric" step="1" min="0" max="11" value={heightInches} onChange={e => setHeightInches(e.target.value)} placeholder="8" className={inputClass} /></div>
                  </div>
                </div>
                <div className="rounded-xl border border-gray-200 p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div><p className="text-sm font-semibold text-gray-800">Add your location</p><p className="mt-1 text-xs leading-5 text-gray-500">This is optional and helps us show more relevant people nearby.</p></div>
                    <button type="button" onClick={handleLocation} className="shrink-0 rounded-full border border-pink-200 px-3 py-2 text-xs font-semibold text-pink-700 transition hover:bg-pink-50">{location ? 'Update' : 'Share location'}</button>
                  </div>
                  {location && <p className="mt-2 text-xs font-medium text-green-700">Location added</p>}
                </div>
              </div>
            )}

            {error && <div role="alert" className="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

            <div className="mt-8 flex items-center justify-between gap-3 border-t border-gray-100 pt-6">
              <button type="button" onClick={handleBack} disabled={step === 0 || isSaving} className="rounded-full px-5 py-3 text-sm font-semibold text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-30">Back</button>
              {step < steps.length - 1 ? (
                <button type="button" onClick={handleNext} className="rounded-full bg-gradient-to-r from-pink-600 to-rose-500 px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-200 transition hover:-translate-y-0.5 hover:shadow-xl focus:outline-none focus:ring-4 focus:ring-pink-200">Continue <span aria-hidden="true">→</span></button>
              ) : (
                <button type="submit" disabled={isSaving} className="rounded-full bg-gradient-to-r from-pink-600 to-rose-500 px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-200 transition hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-wait disabled:opacity-60 focus:outline-none focus:ring-4 focus:ring-pink-200">{isSaving ? 'Saving profile…' : 'Complete profile'}</button>
              )}
            </div>
            <p className="mt-4 text-center text-xs text-gray-400">You can update most of these details anytime in your profile settings.</p>
          </form>
        </div>
      </section>
    </main>
  );
};

export default Onboarding;
