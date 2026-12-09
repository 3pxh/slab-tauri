// "Support Slab": optional tips through the App Store (see src/lib/tipJar.ts).
import React from 'react';
import { FiHeart, FiX } from 'react-icons/fi';
import { TipProduct, buyTip, tipCount } from '../lib/tipJar';
import { sound } from '../lib/sound';

interface SupportSheetProps {
  products: TipProduct[];
  onClose: () => void;
}

type State = { kind: 'choose' } | { kind: 'buying'; id: string } | { kind: 'thanks' } | { kind: 'pending' };

const SupportSheet: React.FC<SupportSheetProps> = ({ products, onClose }) => {
  const [state, setState] = React.useState<State>({ kind: 'choose' });
  const [error, setError] = React.useState<string | null>(null);
  const [supportedBefore] = React.useState(() => tipCount() > 0);

  const buy = async (id: string) => {
    setError(null);
    setState({ kind: 'buying', id });
    try {
      const status = await buyTip(id);
      if (status === 'purchased') { sound.success(); setState({ kind: 'thanks' }); }
      else if (status === 'pending') setState({ kind: 'pending' });
      else setState({ kind: 'choose' });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setState({ kind: 'choose' });
    }
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && state.kind !== 'buying') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, state.kind]);

  const done = state.kind === 'thanks' || state.kind === 'pending';

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 sm:p-4"
      onClick={() => { if (state.kind !== 'buying') onClose(); }}
    >
      <div
        className="bg-white w-full sm:max-w-md md:max-w-lg rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 md:p-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] relative"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="support-title"
      >
        <button
          onClick={onClose}
          disabled={state.kind === 'buying'}
          className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-40"
          aria-label="Close"
        >
          <FiX size="1.25rem" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-pink-100 flex items-center justify-center mb-3">
            <FiHeart className="w-7 h-7 md:w-8 md:h-8 text-pink-500 fill-pink-500" />
          </div>
          {done ? (
            <>
              <h2 id="support-title" className="text-2xl md:text-3xl font-bold text-gray-900">Thank you!</h2>
              <p className="mt-2 text-gray-600 md:text-lg">
                {state.kind === 'pending'
                  ? 'Your tip is waiting for approval. Thank you for supporting Slab.'
                  : 'Your support means a lot and helps me make more games.'}
              </p>
              <button onClick={onClose} className="mt-6 w-full py-3 md:py-4 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-semibold md:text-lg">
                Done
              </button>
            </>
          ) : (
            <>
              <h2 id="support-title" className="text-2xl md:text-3xl font-bold text-gray-900">Support Slab</h2>
              <p className="mt-2 text-gray-600 md:text-lg">
                Slab is free, with no ads and no tracking. If you enjoy it, a tip helps me make more games.
              </p>
              {supportedBefore && <p className="mt-2 text-sm md:text-base text-pink-600 font-medium">You've supported Slab before. Thank you!</p>}

              <div className="mt-5 w-full space-y-2.5 md:space-y-3">
                {products.map(p => {
                  const buying = state.kind === 'buying' && state.id === p.id;
                  return (
                    <button
                      key={p.id}
                      onClick={() => buy(p.id)}
                      disabled={state.kind === 'buying'}
                      className="w-full flex items-center gap-3 px-4 py-3 md:px-5 md:py-4 rounded-2xl border-2 border-pink-100 bg-pink-50 hover:bg-pink-100 hover:border-pink-200 text-left transition-colors disabled:opacity-60"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-gray-900 md:text-lg">{p.displayName}</div>
                        {p.description && <div className="text-sm md:text-base text-gray-600">{p.description}</div>}
                      </div>
                      <span className="flex-shrink-0 min-w-[4.5rem] text-center px-3 py-1.5 rounded-full bg-pink-500 text-white font-bold md:text-lg tabular-nums">
                        {buying ? '…' : p.displayPrice}
                      </span>
                    </button>
                  );
                })}
              </div>

              {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
              <p className="mt-4 text-xs md:text-sm text-gray-500">Tips are optional and don't unlock anything. Payment goes through the App Store.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportSheet;
