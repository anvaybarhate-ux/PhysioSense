const express = require('express');
const router = express.Router();
const Notification = require('../db/Notification');
const { authenticate } = require('../auth/middleware');

router.use(authenticate);

// GET /api/notifications
router.get('/', async (req, res) => {
  try {
    const notifications = await Notification.find({ user_id: req.user.id })
      .sort({ created_at: -1 })
      .limit(50);
    const unread_count = notifications.filter(n => !n.read).length;
    res.json({ notifications, unread_count });
  } catch (error) {
    console.error('Fetch notifications error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to fetch notifications' } });
  }
});

// PATCH /api/notifications/:id/read
router.patch('/:id/read', async (req, res) => {
  try {
    const notif = await Notification.findById(req.params.id);
    if (!notif) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Notification not found' } });
    }
    if (notif.user_id.toString() !== req.user.id) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Not authorized to update this notification' } });
    }
    notif.read = true;
    await notif.save();
    res.json(notif);
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Failed to mark notification read' } });
  }
});

module.exports = router;
