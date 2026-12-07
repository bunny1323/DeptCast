import jwt from 'jsonwebtoken';
import prisma from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'fallback_secret_for_dev_only';

// Protect routes that require a logged-in user
export const requireAuth = async (req, res, next) => {
  let token;
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.toLowerCase().startsWith('bearer')) {
    try {
      token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      
      const user = await prisma.user.findUnique({
          where: { id: decoded.id }
      });

      if (!user) {
        return res.status(401).json({ error: 'User not found. Please log out and sign up again on this environment.' });
      }
      
      delete user.passwordHash;
      req.user = { ...user, _id: user.id };
      next();
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        return res.status(401).json({ error: 'Token expired. Please login again.' });
      }
      if (error.name === 'JsonWebTokenError') {
         return res.status(401).json({ error: 'Invalid authentication session. Please log out and login again.' });
      }

      if (error.code && error.code.startsWith('P')) {
          console.error('[AUTH] Database connection failed:', error.code);
          return res.status(500).json({ error: 'Database connection failed. Check your DATABASE_URL.' });
      }
      console.error('[AUTH] Authentication failed:', error.name);
      res.status(401).json({ error: 'Not authorized, token failed' });
    }
  } else {
    res.status(401).json({ error: 'Not authorized, no token' });
  }
};

// Protect routes that require tenant isolation
export const requireTenant = async (req, res, next) => {
  // Never trust frontend header blindly.
  // The header dictates *which* org the user *wants* to act as.
  // Defaults to user's current trackable org if header missing.
  const requestedOrgId = req.headers['x-organization-id'] || req.user.currentOrganizationId?.toString();
  
  if (!requestedOrgId) {
    return res.status(400).json({ error: 'Organization context required' });
  }

  try {
    // Validate that the user actually belongs to this organization
    const membership = await prisma.membership.findFirst({ 
      where: {
          userId: req.user.id || req.user._id, 
          organizationId: requestedOrgId 
      },
      include: {
          organization: true
      }
    });

    if (!membership) {
      return res.status(403).json({ error: 'Access denied: You do not belong to this organization' });
    }

    // Attach verified tenant info to the request
    req.membership = membership;
    req.org = { ...membership.organization, _id: membership.organization.id };
    
    next();
  } catch (err) {
    console.error('[TENANT] Membership verification failed:', err.code || err.name);
    res.status(500).json({ error: 'Tenant verification failed' });
  }
};

// Protect routes based on explicit roles
export const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.membership || !allowedRoles.includes(req.membership.role)) {
      return res.status(403).json({ 
        error: `Access denied: Requires one of [${allowedRoles.join(', ')}] role` 
      });
    }
    next();
  };
};
