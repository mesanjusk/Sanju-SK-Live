'use client';
import React from 'react';
import App from './App';
import {FavoritesProvider} from './context/FavoritesContext';
import ErrorBoundary from './components/common/ErrorBoundary';
export default function Root(){return <ErrorBoundary><FavoritesProvider><App/></FavoritesProvider></ErrorBoundary>}