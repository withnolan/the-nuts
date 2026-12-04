import { useTilt } from './motion.js';

// The membership card preview. It fills in with the visitor's name as they type.
export function MemberCard({ t, name, course, validUntil, paid }) {
  const ref = useTilt();
  return (
    <div className="card-stage">
      <div className={`member-card${paid ? ' is-paid' : ''}`} ref={ref} aria-hidden="true">
        <div className="mc-sheen" />
        <div className="mc-top">
          <span className="mc-logo">
            SEA<span className="wordmark-dot">.</span>
          </span>
          <span className="mc-label">{t.card.label}</span>
        </div>
        <div className={`mc-name${name ? '' : ' is-empty'}`}>{name || t.card.namePlaceholder}</div>
        <div className="mc-bottom">
          <div>
            <span className="mc-k">{t.card.course}</span>
            <span className="mc-v">{course}</span>
          </div>
          <div>
            <span className="mc-k">{t.card.validUntil}</span>
            <span className="mc-v">{validUntil}</span>
          </div>
          <div className="mc-state">
            <span className="mc-dot" />
            {paid ? t.card.paid : t.card.pending}
          </div>
        </div>
        {paid && <div className="mc-stamp">{t.card.paid}</div>}
      </div>
    </div>
  );
}
