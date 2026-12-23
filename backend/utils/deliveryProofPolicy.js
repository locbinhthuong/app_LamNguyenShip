// Rollout gate controlled only by the server. Keep legacy clients working until
// both store releases are available; new clients may already upload evidence.
const isDeliveryProofRequired = () => String(process.env.DELIVERY_PROOF_REQUIRED || '').trim().toLowerCase() === 'true';
const completionStatuses = required => required ? ['PICKED_UP', 'DELIVERING'] : ['ACCEPTED', 'PICKED_UP', 'DELIVERING'];
module.exports = { isDeliveryProofRequired, completionStatuses };
