import { lazy, Suspense, useState, useEffect } from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {groups,roleLabels,visibleNavigation,canManageFinance} from './admin/workspaceNavigation.mjs';
import {
  Box, Drawer, AppBar, Toolbar, Typography, IconButton, List, ListItem,
  ListItemButton, ListItemIcon, ListItemText, Avatar, Divider,
  Button, useMediaQuery, createTheme, ThemeProvider, CssBaseline, Chip,
  Tooltip, TextField, Alert, CircularProgress,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardIcon from '@mui/icons-material/Dashboard';
import Inventory2Icon from '@mui/icons-material/Inventory2';
import CategoryIcon from '@mui/icons-material/Category';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import LabelIcon from '@mui/icons-material/Label';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import SelfImprovementIcon from '@mui/icons-material/SelfImprovement';
import ImageIcon from '@mui/icons-material/Image';
import PeopleIcon from '@mui/icons-material/People';
import SettingsIcon from '@mui/icons-material/Settings';
import LogoutIcon from '@mui/icons-material/Logout';
import BarChartIcon from '@mui/icons-material/BarChart';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import LeaderboardIcon from '@mui/icons-material/Leaderboard';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import InboxIcon from '@mui/icons-material/Inbox';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';

import AnalyticsPage from '../pages/admin/AnalyticsPage';
import CategoryManager from '../pages/admin/CategoryManager';
import SubcategoryManager from '../pages/admin/SubcategoryManager';
import TitleManager from '../pages/admin/TitleManager';
import PriceManager from '../pages/admin/PriceManager';
import BannerManager from '../pages/admin/BannerManager';
import UserManager from '../pages/admin/UserManager';
import ReligionManager from '../pages/admin/ReligionManager';
import ConfiManager from '../pages/admin/ConfiManager';
import WhatsAppBotManager from '../pages/admin/WhatsAppBotManager';
import LeadsManager from '../pages/admin/LeadsManager';
import InboxManager from '../pages/admin/InboxManager';
import VideoManager from '../pages/admin/VideoManager';
import OrdersManager from '../pages/admin/OrdersManager';
const ProductCatalogue = lazy(() => import('../admin/productForm/ProductCatalogue'));
import AdminWorkspaceFrame, { EMBEDDED_ADMIN } from './AdminWorkspaceFrame';
import CalendarWorkspace from './CalendarWorkspace';
import TemplateStudio from '../pages/admin/TemplateStudio';
import ArtworkStudio from '../pages/admin/ArtworkStudio';
import api from '../api';
import MediaMaintenance from '../pages/admin/MediaMaintenance';
import { PageContainer } from './admin/AdminUiKit';
import WorkspaceOverview from './admin/WorkspaceOverview';

const MediaLibrary = lazy(() => import('../pages/admin/MediaLibrary'));
const DesignStudio = lazy(() => import('../studio/DesignStudio'));
const CartOrders = lazy(() => import('../pages/admin/CartOrders'));
const PriceApproval = lazy(() => import('../pages/admin/storefront/PriceApproval'));
const LeadPipeline = lazy(() => import('../pages/admin/storefront/LeadPipeline'));
const Quotations = lazy(() => import('../pages/admin/storefront/Quotations'));
const Marketing = lazy(() => import('../pages/admin/storefront/Marketing'));
const StoreProducts = lazy(() => import('../pages/admin/storefront/StoreProducts'));
const PhotoUpload = lazy(() => import('../pages/admin/storefront/PhotoUpload'));
const PriceCheck = lazy(() => import('../pages/admin/storefront/PriceCheck'));
const StoreSettings = lazy(() => import('../pages/admin/storefront/StoreSettings'));
const CustomerOrders = lazy(() => import('../pages/admin/CustomerOrders'));

const WorkspacePayments = lazy(() => import('../pages/admin/WorkspacePayments'));

const DRAWER_WIDTH = 256;
const MINI_WIDTH = 64;

const ROLE_COLORS = { admin: 'error', manager: 'warning', staff: 'primary', sales: 'info', viewer: 'default' };

const theme = createTheme({
  palette: {
    primary: { main: '#6650a4', light: '#eee8fa', dark: '#433174' },
    background: { default: '#f7f7fa' },
  },
  shape: { borderRadius: 12 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiDrawer: {
      styleOverrides: {
        paper: { border: 'none', boxShadow: '2px 0 8px rgba(0,0,0,.06)' },
      },
    },
  },
});

// All nav items with required permission key
const ALL_NAV = [
  { key: 'overview',      label: 'Dashboard',     Icon: DashboardIcon,       permission: 'canViewDashboard' },
  { key: 'analytics',     label: 'Analytics',     Icon: BarChartIcon,        permission: 'canViewAnalytics' },
  { key: 'customers',     label: 'Customers',            Icon: PeopleIcon,      permission: 'canManageOrders' },
  { key: 'orders',        label: 'Orders & production', Icon: AttachMoneyIcon, permission: 'canManageOrders' },
  { key: 'cart-orders',   label: 'Website cart orders', Icon: ShoppingCartIcon, permission: 'canManageOrders' },
  { key: 'leads',         label: 'Leads',         Icon: LeaderboardIcon,     permission: 'canManageLeads' },
  { key: 'inbox',         label: 'WA Inbox',      Icon: InboxIcon,           permission: 'canManageWhatsApp' },
  { key: 'calendar', label: 'SK Calendar', Icon: Inventory2Icon, permission: 'canManageUsers' },
  ...(EMBEDDED_ADMIN ? [{ key: 'calendar-artwork-review', label: 'Calendar artwork review', Icon: ImageIcon, permission: 'canReviewCalendarArtwork' }] : []),
  ...(EMBEDDED_ADMIN ? [
    { key: 'wedding-pdfs', label: 'Wedding PDFs', Icon: ImageIcon, permission: 'canManageWeddingPdfStudio' },
    { key: 'einvite', label: 'E‑Invite', Icon: ImageIcon, permission: 'canManageInvitationStudio' },
  ] : []),
  { key: 'design-studio', label: 'SK Design Studio', Icon: ImageIcon, permission: 'canManageProducts' },
  { key: 'artwork-studio', label: 'AI Artwork & Print', Icon: ImageIcon, permission: 'canManageProducts' },
  { key: 'templates', label: 'Design Templates', Icon: ImageIcon, permission: 'canManageProducts' },
  { key: 'media-library',label:'Media library',Icon:ImageIcon,permission:'canManageProducts' },
  { key: 'media-maintenance',label:'Media maintenance',Icon:SettingsIcon,permission:'canManageUsers' },
  { key: 'listings',      label: 'Products',      Icon: Inventory2Icon,      permission: 'canManageProducts' },
  { key: 'videos',        label: 'Videos',        Icon: VideoLibraryIcon,    permission: 'canManageProducts' },
  { key: 'categories',    label: 'Categories',    Icon: CategoryIcon,        permission: 'canManageCategories' },
  { key: 'subcategories', label: 'Subcategories', Icon: AccountTreeIcon,     permission: 'canManageCategories' },
  { key: 'titles',        label: 'Titles',        Icon: LabelIcon,           permission: 'canManageProducts' },
  { key: 'prices',        label: 'Prices',        Icon: AttachMoneyIcon,     permission: 'canManageProducts' },
  { key: 'religions',     label: 'Religions',     Icon: SelfImprovementIcon, permission: 'canManageProducts' },
  { key: 'banners',       label: 'Banners',       Icon: ImageIcon,           permission: 'canManageBanners' },
  { key: 'payments', label: 'Payments', Icon: AttachMoneyIcon, permission: 'canManageOrders' },
  { key: 'whatsapp-bot',  label: 'WhatsApp Bot',  Icon: WhatsAppIcon,        permission: 'canManageWhatsApp' },
  { key: 'users',         label: 'Users',         Icon: PeopleIcon,          permission: 'canManageUsers' },
  { key: 'confis',        label: 'Settings',      Icon: SettingsIcon,        permission: 'canManageSettings' },
  { key: 'price-approval', label: 'Price approval', Icon: ShoppingCartIcon,  permission: 'canManageOrders' },
  { key: 'lead-follow-up', label: 'Lead follow-up', Icon: LeaderboardIcon,   permission: 'canManageLeads' },
  { key: 'quotations',    label: 'Quotations',    Icon: AttachMoneyIcon,     permission: 'canManageOrders' },
  { key: 'marketing',     label: 'Marketing',     Icon: BarChartIcon,        permission: 'canViewAnalytics' },
  { key: 'store-products', label: 'Shop catalogue', Icon: Inventory2Icon,    permission: 'canManageProducts' },
  { key: 'store-photos',  label: 'Add photos in bulk', Icon: ImageIcon,      permission: 'canManageProducts' },
  { key: 'store-prices',  label: 'Price check',   Icon: LabelIcon,           permission: 'canManageProducts' },
  { key: 'store-settings', label: 'Shop settings', Icon: SettingsIcon,       permission: 'canManageSettings' },
];

export default function AdminDashboard() {
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const location=useLocation(),navigate=useNavigate();
  const [session,setSession]=useState(null),[sessionError,setSessionError]=useState(''),[attempt,setAttempt]=useState(0),[search,setSearch]=useState('');
  const [requestedTab,setRequestedTab]=useState(()=>new URLSearchParams(location.search).get('tab')||localStorage.getItem('adminTab')||'overview');
  useEffect(()=>{setRequestedTab(new URLSearchParams(location.search).get('tab')||'overview')},[location.search]);
  useEffect(()=>{
    let current=true;
    if(!localStorage.getItem('authToken')){navigate('/login?next='+encodeURIComponent('/admin'+location.search),{replace:true});return}
    setSession(null);setSessionError('');
    const controller=new AbortController();
    api.get('/api/users/session',{signal:controller.signal,timeout:12000}).then(({data})=>{
      if(!current)return;
      if(!data?.id||!data?.role||!data?.permissions||!Object.hasOwn(roleLabels,data.role))throw Error('Invalid session');
      setSession(data);
    }).catch(error=>{
      if(!current)return;
      if(error.response?.status===401){localStorage.removeItem('authToken');navigate('/login?next='+encodeURIComponent('/admin'+location.search),{replace:true});return}
      setSessionError('Your account permissions could not be verified. Retry or sign in again.');
    });
    return()=>{current=false;controller.abort()};
  },[attempt,navigate]);
  const userName=session?.name||'Team member',userRole=session?.role||'',permissions=session?.permissions||{};
  const NAV=visibleNavigation(ALL_NAV,session);
  const activeTab=NAV.some(n=>n.key===requestedTab)?requestedTab:NAV[0]?.key;
  const handleTab=key=>{
    if(!NAV.some(n=>n.key===key))return;
    setRequestedTab(key);navigate('/admin?tab='+encodeURIComponent(key));
    localStorage.setItem('adminTab',key);
    if(isMobile)setMobileOpen(false);
  };

  const handleLogout = async () => {
    localStorage.removeItem('User_name');
    localStorage.removeItem('adminTab');
    localStorage.removeItem('authToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('userPermissions');
    if (import.meta.env.VITE_SK_STORE_EMBEDDED === '1') {
      await fetch('/_sk-store/api/pdf-studio-auth/session', { method: 'DELETE', signal: AbortSignal.timeout(4000) }).catch(() => {});
    }
    window.location.replace('/login');
  };

  const drawerWidth = isMobile ? DRAWER_WIDTH : (collapsed ? MINI_WIDTH : DRAWER_WIDTH);

  // Newer tools, in their own menu group.
  const shopTool = (key) => {
    switch (key) {
      case 'price-approval': return <PriceApproval />;
      case 'lead-follow-up': return <LeadPipeline isAdmin={userRole === 'admin'} />;
      case 'quotations':    return <Quotations />;
      case 'marketing':     return <Marketing onNavigate={handleTab} />;
      case 'store-products': return <StoreProducts onNavigate={handleTab} canPublish={userRole === 'admin' || permissions?.canManageProducts === true} />;
      case 'store-photos':  return <PhotoUpload onNavigate={handleTab} />;
      case 'store-prices':  return <PriceCheck />;
      case 'store-settings': return <StoreSettings />;
      default: return null;
    }
  };
  const renderContent = () => {
    if(!session||!NAV.some(n=>n.key===activeTab))return null;
    switch (activeTab) {
      case 'overview':      return <WorkspaceOverview key={session.id} onNavigate={handleTab} permissions={permissions} name={userName} role={userRole} />;
      case 'analytics':     return <PageContainer title="Analytics" breadcrumb={['Admin', 'Analytics']}><AnalyticsPage /></PageContainer>;
      case 'customers':     return <Suspense fallback={<CircularProgress size={24} aria-label="Loading customer history" />}><CustomerOrders /></Suspense>;
      case 'cart-orders':   return <Suspense fallback={<CircularProgress size={24} aria-label="Loading cart orders" />}><CartOrders /></Suspense>;
      case 'orders':        return <PageContainer title="Orders" breadcrumb={['Admin', 'Orders']}><OrdersManager canFinance={canManageFinance(session)} /></PageContainer>;
      case 'leads':         return <PageContainer title="Leads" breadcrumb={['Admin', 'Leads']}><LeadsManager /></PageContainer>;
      case 'calendar-artwork-review': return <AdminWorkspaceFrame key="calendarReview" workspace="calendarReview" />;
      case 'calendar':      return EMBEDDED_ADMIN ? <AdminWorkspaceFrame key="calendar" workspace="calendar" /> : <CalendarWorkspace />;
      case 'wedding-pdfs':  return EMBEDDED_ADMIN && <AdminWorkspaceFrame key="weddingPdf" workspace="weddingPdf" />;
      case 'einvite':       return EMBEDDED_ADMIN && <AdminWorkspaceFrame key="einvite" workspace="einvite" />;
      case 'design-studio': return <Suspense fallback={<CircularProgress size={24} aria-label="Loading SK Design Studio" />}><DesignStudio /></Suspense>;
      case 'artwork-studio': return <ArtworkStudio />;
      case 'templates':     return <TemplateStudio key={new URLSearchParams(location.search).get('product')||'all'} initialProductId={new URLSearchParams(location.search).get('product')||''} />;
      case 'payments':      return <Suspense fallback={<CircularProgress size={24} aria-label="Loading payments" />}><WorkspacePayments /></Suspense>;
      case 'media-library': return <Suspense fallback={<CircularProgress size={24} aria-label="Loading media library" />}><MediaLibrary canEditMetadata={userRole === 'admin'} /></Suspense>;
      case 'media-maintenance': return <MediaMaintenance/>;
      case 'listings':      return <Suspense fallback={<CircularProgress size={24} aria-label="Loading products" />}><ProductCatalogue canConfigureCalendarLinks={userRole==='admin'} /></Suspense>;
      case 'videos':        return <VideoManager />;
      case 'categories':    return <CategoryManager />;
      case 'subcategories': return <SubcategoryManager />;
      case 'titles':        return <TitleManager />;
      case 'prices':        return <PriceManager />;
      case 'banners':       return <BannerManager />;
      case 'users':         return <UserManager />;
      case 'confis':        return <ConfiManager />;
      case 'religions':     return <ReligionManager />;
      case 'whatsapp-bot':  return <WhatsAppBotManager />;
      case 'inbox':         return <PageContainer title="WhatsApp Inbox" breadcrumb={['Admin', 'Inbox']}><InboxManager /></PageContainer>;
      default:              return <Suspense fallback={<CircularProgress size={24} aria-label="Loading" />}>{shopTool(activeTab)}</Suspense>;
    }
  };

  if(!session)return <ThemeProvider theme={theme}><CssBaseline/><Box sx={{minHeight:'100vh',display:'grid',placeItems:'center',p:3}}>{sessionError?<Alert severity="error" action={<Button onClick={()=>setAttempt(a=>a+1)}>Retry</Button>}>{sessionError} <Button onClick={handleLogout}>Sign in again</Button></Alert>:<CircularProgress aria-label="Verifying workspace access"/>}</Box></ThemeProvider>;
  const title = NAV.find((n) => n.key === activeTab)?.label || 'Dashboard';

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: 'white' }}>
      <Toolbar sx={{ justifyContent: collapsed && !isMobile ? 'center' : 'space-between', px: 2 }}>
        {(!collapsed || isMobile) && (
          <Typography variant="subtitle1" fontWeight={700} color="primary.main">SANJU SK · Workspace</Typography>
        )}
        {!isMobile && (
          <IconButton size="small" onClick={() => setCollapsed((p) => !p)} sx={{ color: 'primary.main' }}>
            <ChevronLeftIcon sx={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: '.2s' }} />
          </IconButton>
        )}
      </Toolbar>
      <Divider />

      {/* User info */}
      {(!collapsed || isMobile) && (
        <Box sx={{ px: 2, py: 1.5, bgcolor: 'primary.light', display: 'flex', alignItems: 'center', gap: 1 }}>
          <Avatar sx={{ bgcolor: 'primary.main', width: 32, height: 32, fontSize: 13 }}>
            {userName.charAt(0).toUpperCase()}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" fontWeight={600} noWrap display="block">{userName}</Typography>
            <Chip label={roleLabels[userRole]||userRole} size="small" color={ROLE_COLORS[userRole] || 'default'} sx={{ height: 16, fontSize: 10 }} />
          </Box>
        </Box>
      )}

      {(!collapsed||isMobile)&&<Box sx={{px:2,pt:2}}><TextField fullWidth size="small" label="Find a section" value={search} onChange={e=>setSearch(e.target.value)}/></Box>}
      <List sx={{ flex: 1, overflow: 'auto', py: 1 }}>
        {groups.map(([group,keys])=>{const entries=keys.map(key=>NAV.find(n=>n.key===key)).filter(Boolean).filter(n=>!search||n.label.toLowerCase().includes(search.toLowerCase()));return entries.length>0&&<Box key={group} sx={{pb:1}}>{(!collapsed||isMobile)&&<Typography variant="overline" color="text.secondary" sx={{px:2,fontWeight:700,letterSpacing:'.06em'}}>{group}</Typography>}{entries.map(({ key, label, Icon }) => (
          <ListItem key={key} disablePadding>
            <Tooltip title={collapsed && !isMobile ? label : ''} placement="right">
              <ListItemButton
                selected={activeTab === key}
                onClick={() => handleTab(key)}
                sx={{
                  mx: 1, borderRadius: 2, mb: 0.5,
                  '&.Mui-selected': { bgcolor: 'primary.light', color: 'primary.dark' },
                  '&.Mui-selected:hover': { bgcolor: 'primary.light' },
                  justifyContent: collapsed && !isMobile ? 'center' : 'flex-start',
                  minHeight: 44,
                }}
              >
                <ListItemIcon sx={{ minWidth: collapsed && !isMobile ? 0 : 36, color: 'inherit', justifyContent: 'center' }}>
                  <Icon fontSize="small" />
                </ListItemIcon>
                {(!collapsed || isMobile) && <ListItemText primary={label} primaryTypographyProps={{ fontSize: 14 }} />}
              </ListItemButton>
            </Tooltip>
          </ListItem>
        ))}</Box>})}
      </List>
      <Divider />
      <List sx={{ py: 1 }}>
        <ListItem disablePadding>
          <ListItemButton
            onClick={handleLogout}
            sx={{
              mx: 1, borderRadius: 2, color: 'error.main',
              justifyContent: collapsed && !isMobile ? 'center' : 'flex-start',
              minHeight: 44,
            }}
          >
            <ListItemIcon sx={{ minWidth: collapsed && !isMobile ? 0 : 36, color: 'error.main', justifyContent: 'center' }}>
              <LogoutIcon fontSize="small" />
            </ListItemIcon>
            {(!collapsed || isMobile) && <ListItemText primary="Logout" primaryTypographyProps={{ fontSize: 14 }} />}
          </ListItemButton>
        </ListItem>
      </List>
    </Box>
  );

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ display: 'flex', minHeight: '100vh' }}>
        {/* Mobile top AppBar */}
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            display: { md: 'none' },
            bgcolor: 'white',
            color: 'text.primary',
            borderBottom: '1px solid',
            borderColor: 'divider',
            zIndex: (t) => t.zIndex.drawer + 1,
          }}
        >
          <Toolbar>
            <IconButton edge="start" color="inherit" aria-label="Open navigation" onClick={() => setMobileOpen((p) => !p)} sx={{ mr: 1 }}>
              <MenuIcon />
            </IconButton>
            <Typography variant="h6" fontWeight={600} flexGrow={1}>{title}</Typography>
            <Avatar sx={{ bgcolor: 'primary.main', width: 32, height: 32, fontSize: 14 }}>
              {userName.charAt(0).toUpperCase()}
            </Avatar>
          </Toolbar>
        </AppBar>

        {/* Mobile Drawer */}
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: DRAWER_WIDTH } }}
        >
          {drawerContent}
        </Drawer>

        {/* Desktop Drawer */}
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', md: 'block' },
            width: drawerWidth,
            flexShrink: 0,
            transition: 'width .2s',
            '& .MuiDrawer-paper': {
              width: drawerWidth,
              overflowX: 'hidden',
              transition: 'width .2s',
              boxSizing: 'border-box',
            },
          }}
        >
          {drawerContent}
        </Drawer>

        {/* Main content */}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            bgcolor: 'background.default',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {/* Desktop TopBar */}
          <AppBar
            position="sticky"
            elevation={0}
            sx={{
              display: { xs: 'none', md: 'flex' },
              bgcolor: 'white',
              color: 'text.primary',
              borderBottom: '1px solid',
              borderColor: 'divider',
            }}
          >
            <Toolbar sx={{ justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="caption" color="text.secondary">Business workspace</Typography>
                <Typography variant="h6" fontWeight={600} lineHeight={1.2}>{title}</Typography>
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Chip label={roleLabels[userRole]||userRole} size="small" color={ROLE_COLORS[userRole] || 'default'} />
                <Avatar sx={{ bgcolor: 'primary.main', width: 36, height: 36, fontSize: 14 }}>
                  {userName.charAt(0).toUpperCase()}
                </Avatar>
                <Typography variant="body2" fontWeight={500} sx={{ display: { sm: 'block', xs: 'none' } }}>
                  {userName}
                </Typography>
              </Box>
            </Toolbar>
          </AppBar>

          {/* Offset for mobile AppBar */}
          <Box sx={{ display: { md: 'none' }, height: 56 }} />

          <Box sx={{ p: { xs: 2, md: 4 }, flex: 1 }}>
            {NAV.length?renderContent():<Alert severity="info">No workspace tools are enabled for this account. Ask your administrator to assign access.</Alert>}
          </Box>
        </Box>
      </Box>
    </ThemeProvider>
  );
}
