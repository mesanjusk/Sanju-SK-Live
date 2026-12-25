import {useEffect} from 'react';
import {useLocation} from 'react-router-dom';
import {trackAnalyticsEvent} from './analytics.js';
export * from './analytics.js';

export function useAnalytics(){
  const location=useLocation();
  useEffect(()=>{
    const page=()=>trackAnalyticsEvent('pageview');
    page();
    window.addEventListener('sk-analytics-consent',page);
    return()=>window.removeEventListener('sk-analytics-consent',page);
  },[location.pathname]);
}
