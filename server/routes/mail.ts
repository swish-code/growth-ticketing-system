import { Router } from 'express';
import { resolveViewer } from '../auth';
import { TEST_MAIL_RECIPIENT, sendTestMail } from '../mailer';

export const mailRouter = Router();

/** Administrators only: send one real test message and report exactly what happened. */
mailRouter.post('/test', async (req, res) => {
  const viewer = await resolveViewer(req);
  if (!viewer) return res.status(401).json({ error: 'Not signed in.' });
  if (!viewer.isAdmin) return res.status(403).json({ error: 'Administrators only.' });
  const result = await sendTestMail(viewer.email);
  return res.json({ ...result, recipient: TEST_MAIL_RECIPIENT });
});
