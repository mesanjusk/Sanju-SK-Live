import React, { Suspense, lazy, useEffect, useState } from 'react';
import { armSplashTimeout, hideSplash } from './splash/splash';
import { BrowserRouter as Router, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import api from './api';
import SEO from './components/SEO';
import LoadingSkeleton from './components/common/LoadingSkeleton';
import { routeMeta } from './config/routeMeta';
import NotFound from './pages/NotFound';
import { useAnalytics } from './hooks/useAnalytics';
import { checkAndApplyAccessToken } from './components/ScrollGatePopup';
import CallReminder from './components/mobile/CallReminder';
import PinterestDesktopRail from './components/mobile/PinterestDesktopRail';
import Home from './components/Home';
import {legacyAdminRoutes} from './components/admin/workspaceNavigation.mjs';
import './styles/public-theme.css';
import './styles/pinterest-unified-2026.css';

// Apply ?access=TOKEN from URL before anything renders
checkAndApplyAccessToken();

// Load the storefront with the initial app bundle to avoid a second loading-screen flash.
const AllListing     = lazy(() => import('./components/allLisiting'));
const StoryGallery   = lazy(() => import('./components/StoryGallery'));
const Upload         = lazy(() => import('./components/Upload'));
const Insta          = lazy(() => import('./components/Insta'));
const Listing        = lazy(() => import('./components/listing'));
const ListingDetails = lazy(() => import('./components/ListingDetails'));
const Profile        = lazy(() => import('./components/Profile'));
const Login          = lazy(() => import('./pages/login'));
const AddInsta       = lazy(() => import('./pages/addInsta'));
const AddSize        = lazy(() => import('./pages/addSize'));
const AddSEOT        = lazy(() => import('./pages/addSEOT'));
const AddSEOD        = lazy(() => import('./pages/addSEOD'));
const AddSEOK        = lazy(() => import('./pages/addSEOK'));
const List           = lazy(() => import('./components/list'));
const SocialMedia    = lazy(() => import('./components/SocialMedia'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
const Contact        = lazy(() => import('./components/Contact'));
const AllCategory    = lazy(() => import('./components/allCategory'));
const Favorites      = lazy(() => import('./components/Favorites'));
const ProductListing = lazy(() => import('./pages/ProductListing'));
const MisCatalogue = lazy(() => import('./pages/MisCatalogue'));
const MisProduct = lazy(() => import('./pages/MisProduct'));
const Cart = lazy(() => import('./pages/Cart'));
const PrintStudio = lazy(() => import('./pages/PrintStudio'));
const ProductDetail  = lazy(() => import('./pages/ProductDetail'));
const Checkout = lazy(() => import('./pages/Checkout'));
const TrackOrder = lazy(() => import('./pages/TrackOrder'));
const OrderInformation = lazy(() => import('./pages/OrderInformation'));
const Personalise = lazy(() => import('./pages/Personalise'));
const SiteTags = lazy(() => import('./storefront/client/SiteTags'));
// Newer shop pages: filters, estimates, shortlists, packages and request status.
const shopPage = (name) => lazy(() => import('./storefront/ShopPages').then((m) => ({ default: m[name] })));
const ShopCategory = shopPage('ShopCategory');
const ShopProduct = shopPage('ShopProduct');
const ShopPackages = shopPage('ShopPackages');
const ShopCompare = shopPage('ShopCompare');
const ShopShortlist = shopPage('ShopShortlist');
const ShopSharedList = shopPage('ShopSharedList');
const ShopOrderStatus = shopPage('ShopOrderStatus');

const PageWithSeo = ({ children }) => {
  const { pathname } = useLocation();
  const dynamicMeta =
    (pathname.startsWith('/product-view/') && {
      title: 'Product Preview',
      description: 'View a product from SANJU SK Digital – Mahi Creation.',
      noIndex: true,
    }) ||
    (pathname.startsWith('/products/') && {
      title: 'Product Details',
      description: 'View product details, pricing and order on WhatsApp.',
    }) ||
    (pathname.startsWith('/shop/') && {
      title: 'Shop',
      description: 'Compare designs, see an estimate for your quantity and ask for a quotation.',
    }) ||
    (pathname.startsWith('/listing/') && {
      title: 'Listing Details',
      description: 'Explore listing information, media, and specifications.',
    }) ||
    (pathname.startsWith('/subcategory/') && {
      title: 'Subcategory',
      description: 'Browse filtered products in this subcategory.',
    }) ||
    (pathname.startsWith('/list/') && {
      title: 'List Item',
      description: 'View details for this selected list item.',
    });

  const meta = routeMeta[pathname] || dynamicMeta || {
    title: 'Page',
    description: 'Explore products and services.',
  };

  return (
    <>
      <SEO title={meta.title} description={meta.description} pathname={pathname} noIndex={meta.noIndex} />
      {children}
    </>
  );
};

function LegacyCategoryRedirect() {
  const { id } = useParams();
  return <Navigate to={'/products?category=' + encodeURIComponent(id || '')} replace />;
}

// The home feed releases the splash itself once its first designs are loaded;
// every other page releases it as soon as its screen has loaded.
function SplashRelease({ pathname }) {
  useEffect(() => { if (pathname !== '/') hideSplash(); }, [pathname]);
  return null;
}
// While the splash is up it is the only loading screen; afterwards, route changes show a skeleton.
function RouteLoading() {
  return typeof document !== 'undefined' && document.getElementById('sk-splash') ? null : <div className="p-8"><LoadingSkeleton count={3} /></div>;
}

function AppRoutes() {
  useAnalytics();
  const { pathname } = useLocation();
  const isPrivateRoute = /^\/(?:admin|login|profile|upload|add|listing|list\/|allListing|SocialMedia)/i.test(pathname);
  // The print studio is a full-screen editor with its own tool rail.
  const isEditor = /^\/cart\/[^/]+\/studio\/?$/.test(pathname);
  return (
    <PageWithSeo>
      <div className={isPrivateRoute ? undefined : 'sk-public-site'}>
        {!isPrivateRoute && !isEditor && <PinterestDesktopRail />}
        <Suspense fallback={<RouteLoading />}>
        <SplashRelease pathname={pathname} />
        <Routes>
          {/* Main pages */}
          {/* All products now come from MIS, so the home address opens the Shop. */}
          <Route path="/"              element={<Navigate to="/catalogue" replace />} />
          <Route path="/designs"       element={<Home />} />
          <Route path="/products"      element={<ProductListing />} />
          <Route path="/catalogue"     element={<MisCatalogue />} />
          <Route path="/catalogue/:productUuid" element={<MisProduct />} />
          <Route path="/shop"          element={<Navigate to="/catalogue" replace />} />
          <Route path="/shop/:category" element={<ShopCategory />} />
          <Route path="/shop/:category/:id" element={<ShopProduct />} />
          <Route path="/wedding-packages" element={<ShopPackages />} />
          <Route path="/compare" element={<ShopCompare />} />
          <Route path="/shortlist" element={<ShopShortlist />} />
          <Route path="/shared-shortlist" element={<ShopSharedList />} />
          <Route path="/order-status" element={<ShopOrderStatus />} />
          <Route path="/products/:id"  element={<ProductDetail />} />
          {/* Uncached SPA fallback if the Render API cannot serve initial SEO HTML. */}
          <Route path="/product-view/:id" element={<ProductDetail />} />
          <Route path="/allCategories" element={<AllCategory />} />
          <Route path="/allListing"    element={<AllListing />} />
          <Route path="/subcategory/:id" element={<LegacyCategoryRedirect />} />
          <Route path="/favorites"     element={<Favorites />} />
          <Route path="/contact"       element={<Contact />} />

          {/* Legacy listing routes */}

          <Route path="/listing/:id"   element={<ListingDetails />} />
          <Route path="/list"          element={<Listing />} />
          <Route path="/list/:itemId"  element={<List />} />

          {/* Admin */}
          <Route path="/admin"         element={<AdminDashboard />} />
          <Route path="/login"         element={<Login />} />
          <Route path="/profile"       element={<Profile />} />

          {/* Legacy duplicate admin screens now resolve to one permission-checked workspace. */}
          {Object.entries(legacyAdminRoutes).map(([path,tab])=><Route key={path} path={path} element={<Navigate to={'/admin?tab='+tab} replace/>}/>)}

          <Route path="/addInsta"     element={<AddInsta />} />
          <Route path="/addSize"      element={<AddSize />} />

          <Route path="/addSEOT"      element={<AddSEOT />} />
          <Route path="/addSEOD"      element={<AddSEOD />} />
          <Route path="/addSEOK"      element={<AddSEOK />} />


          {/* Other */}
          <Route path="/home1"         element={<Navigate to="/" replace />} />
          <Route path="/story"         element={<StoryGallery />} />
          <Route path="/upload"        element={<Upload />} />
          <Route path="/instagram"     element={<Insta />} />
          <Route path="/SocialMedia"   element={<SocialMedia />} />

          {/* Cart for live MIS products, kept per browser until the customer registers. */}
          <Route path="/cart"      element={<Cart />} />
          <Route path="/cart/:cartItemUuid/studio" element={<PrintStudio />} />
          <Route path="/checkout"  element={<Checkout />} />
          <Route path="/personalise/:productUuid" element={<Personalise />} />
          <Route path="/track-order" element={<TrackOrder />} />
          <Route path="/order-information" element={<OrderInformation />} />
          <Route path="/home"      element={<Navigate to={localStorage.getItem('User_name') ? '/admin' : '/'} replace />} />
          <Route path="/product"   element={<Navigate to="/products" replace />} />
          <Route path="/all-listing" element={<Navigate to="/allListing" replace />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      {!isPrivateRoute && <CallReminder />}
      {!isPrivateRoute && !isEditor && <Suspense fallback={null}><SiteTags /></Suspense>}
      </div>
    </PageWithSeo>
  );
}

function App() {
  const [backendReady, setBackendReady] = useState(false);
  const [warming, setWarming] = useState(false);

  useEffect(() => { armSplashTimeout(); }, []);

  useEffect(() => {
    // After 2 s with no response, show the "waking up" message (Render cold start)
    const warmTimer = setTimeout(() => setWarming(true), 2000);
    // Hard fallback — show app after 30 s regardless
    const fallback = setTimeout(() => { setBackendReady(true); }, 30000);

    api.get('/api/ping')
      .then(() => { clearTimeout(warmTimer); clearTimeout(fallback); setBackendReady(true); })
      .catch(() => { clearTimeout(warmTimer); clearTimeout(fallback); setBackendReady(true); });

    return () => { clearTimeout(warmTimer); clearTimeout(fallback); };
  }, []);

  // Keepalive: ping every 14 min so Render free server never hits the 15-min idle sleep
  useEffect(() => {
    if (!backendReady) return;
    const id = setInterval(() => { api.get('/api/ping').catch(() => {}); }, 14 * 60 * 1000);
    return () => clearInterval(id);
  }, [backendReady]);

  // Render the storefront immediately so crawler-visible content is not blocked
  // by a sleeping backend. Product feeds already fetch asynchronously.
  return (
    <Router>
      <AppRoutes />
    </Router>
  );
}

export default App;
