import { Router } from 'express';
import { parseCalculatorRates } from '../../shared/spec';
import { resolveViewer } from '../auth';
import { loadCalculatorSettings, saveCalculatorRates } from '../calculator';

export const calculatorRouter = Router();

/** Anyone signed in may read the rates (they are the grey boxes on the calculator). */
calculatorRouter.get('/', async (req, res) => {
  const viewer = await resolveViewer(req);
  if (!viewer) return res.status(401).json({ error: 'Not signed in.' });
  return res.json({ settings: await loadCalculatorSettings() });
});

/** Only an administrator may change them. */
calculatorRouter.post('/', async (req, res) => {
  const viewer = await resolveViewer(req);
  if (!viewer) return res.status(401).json({ error: 'Not signed in.' });
  if (!viewer.isAdmin) return res.status(403).json({ error: 'Only an administrator can change the rates.' });

  const rates = parseCalculatorRates(req.body?.rates);
  if (!rates) {
    return res.status(400).json({ error: 'Every rate must be a number greater than 0.' });
  }

  await saveCalculatorRates(rates, viewer.email);
  return res.json({ settings: await loadCalculatorSettings() });
});
