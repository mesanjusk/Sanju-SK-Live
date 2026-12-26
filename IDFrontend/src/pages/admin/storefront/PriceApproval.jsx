import { Typography } from '@mui/material';
import CartOrders, { STAGE_COLOR } from '../CartOrders';
import { ALL_STAGES, PRODUCTION_STAGES, isConfirmed } from '../cartOrderModel.mjs';
import CartJourney from './CartJourney';
import PrintFile from './PrintFile';
import { dayText } from './kit';

// Website cart orders with their final price, the customer's approval, payments,
// proof and print check. The plain list stays under "Website cart orders".
const deliveryText = ({ method, address, city, pincode }) => (method === 'delivery' ? `Deliver to: ${address}, ${city} ${pincode}` : 'Customer will collect');

const Facts = ({ order }) => <>
  {order.weddingDate && <Typography>Wedding date: {dayText(order.weddingDate)}</Typography>}
  {order.neededBy && <Typography>Needed by: {dayText(order.neededBy)}</Typography>}
  {order.delivery && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{deliveryText(order.delivery)}</Typography>}
</>;
const Steps = ({ order, ...rest }) => <CartJourney key={order.journey + order.finalPaise + order.promisedOn} order={order} finance={order.canCancel} {...rest} />;
const LineExtra = ({ line, page, onOpenPage }) => <PrintFile line={line} page={page} onFixAspect={(i) => onOpenPage(i.page)} />;

const SCREEN = {
  tab: 'price-approval', title: 'Price approval', group: 'Shop tools', stages: ALL_STAGES,
  colors: { ...STAGE_COLOR, old_design: 'warning', ready_for_print: 'primary', post_print: 'primary', fitting: 'primary', hold: 'warning' },
  rowNote: (order) => order.journeyLabel,
  isLocked: (stage, order) => PRODUCTION_STAGES.includes(stage) && !isConfirmed(order),
  progressHint: (order) => (isConfirmed(order) ? '' : 'Printing steps open after the order is confirmed.'),
  Facts, Steps, LineExtra,
};

export default function PriceApproval() { return <CartOrders screen={SCREEN} />; }
