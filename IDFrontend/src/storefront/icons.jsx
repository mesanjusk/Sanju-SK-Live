// Line icons drawn for this site: 24 px box, 1.6 px stroke.
const I = ({ d, children, size = 22, fill }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{d ? <path d={d} /> : children}</svg>
);
export const Search = (p) => <I {...p}><circle cx="10.5" cy="10.5" r="6.2" /><path d="m15.2 15.2 5 5" /></I>;
export const Heart = ({ on, ...p }) => <I {...p} fill={on} d="M12 20S4 14.9 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 14.9 12 20 12 20Z" />;
export const Bag = (p) => <I {...p}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></I>;
export const Home = (p) => <I {...p} d="m4 11 8-7 8 7v9h-5v-6H9v6H4v-9Z" />;
export const Cards = (p) => <I {...p}><path d="M8 3.5h11.5V17H8z" /><path d="M4.500 7v13.500H16" /></I>;
export const Close = (p) => <I {...p} d="m6 6 12 12M18 6 6 18" />;
export const Share = (p) => <I {...p}><circle cx="17.500" cy="5.500" r="2.500" /><circle cx="6" cy="12" r="2.500" /><circle cx="17.500" cy="18.500" r="2.500" /><path d="m8.200 10.800 7-4M8.200 13.200l7 4" /></I>;
export const Eye = (p) => <I {...p}><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z" /><circle cx="12" cy="12" r="2.800" /></I>;
export const Filter = (p) => <I {...p} d="M4 6.500h16M7 12h10M10 17.500h4" />;
export const Left = (p) => <I {...p} d="m14.500 5-7 7 7 7" />;
export const Right = (p) => <I {...p} d="m9.500 5 7 7-7 7" />;
export const Check = (p) => <I {...p} d="m5 12.500 4.500 4.500L19 7.500" />;
export const Trash = (p) => <I {...p} d="M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13M10.500 10.500v6M13.500 10.500v6" />;
export const Expand = (p) => <I {...p} d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5" />;
export const Menu = (p) => <I {...p} d="M4 7h16M4 12h16M4 17h16" />;
export const WhatsApp = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 2.200a9.700 9.700 0 0 0-8.300 14.700L2.300 21.800l5-1.300A9.700 9.700 0 1 0 12 2.200Zm0 1.700a8 8 0 1 1-4.200 14.800l-.3-.2-3 .8.8-2.900-.2-.3A8 8 0 0 1 12 3.900Zm-3.400 4c-.2 0-.5.1-.7.4-.3.300-1 1-1 2.300s1 2.700 1.100 2.900c.2.200 1.900 3 4.700 4.100 2.300.9 2.800.7 3.300.7.500-.1 1.600-.7 1.800-1.300.2-.6.200-1.200.2-1.300-.1-.1-.3-.2-.6-.3l-1.700-.8c-.300-.1-.4-.1-.6.100l-.8 1c-.1.200-.3.200-.5.100a6.500 6.500 0 0 1-3.300-2.900c-.200-.3 0-.4.100-.6l.5-.6.200-.4v-.4l-.8-1.900c-.200-.5-.4-.4-.6-.4l-.300-.7Z" /></svg>
);
