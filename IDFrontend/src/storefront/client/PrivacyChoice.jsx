'use client';
import { useEffect, useState } from 'react';
import { analyticsConsent, setAnalyticsConsent } from '../../hooks/analytics.js';
export default function PrivacyChoice() {
  const [choice, setChoice] = useState('unset');
  useEffect(() => { const on = () => setChoice(analyticsConsent()); on(); window.addEventListener('sk-analytics-consent', on); return () => window.removeEventListener('sk-analytics-consent', on); }, []);
  return <><p role="status"><b>Your choice:</b> {choice === 'accepted' ? 'allowed' : choice === 'declined' ? 'declined' : 'not chosen, so nothing is measured'}</p><p className="st-actions"><button type="button" className="st-btn is-line" aria-pressed={choice === 'accepted'} onClick={() => setAnalyticsConsent('accepted')}>Allow measurement</button><button type="button" className="st-btn is-line" aria-pressed={choice === 'declined'} onClick={() => setAnalyticsConsent('declined')}>Decline</button></p></>;
}
