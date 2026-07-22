/**
 * Role and permission utilities
 */

/**
 * Get the user's effective app role
 * If built-in role is admin, treat as admin in app_role as well
 */
export function getUserAppRole(user) {
  if (!user) return 'learner';
  
  // If user is admin, they have admin app_role regardless
  if (user.role === 'admin') {
    return 'admin';
  }
  
  // Otherwise use app_role, default to professional (testing phase: open access)
  return user.app_role || 'professional';
}

/**
 * Check if user can access the professional pathway
 * Allowed: professional, instructor, admin
 */
export function canAccessProfessionalPathway(user) {
  const appRole = getUserAppRole(user);
  return ['professional', 'instructor', 'admin'].includes(appRole);
}

/**
 * Check if user can access the learning pathway
 * Allowed: all roles
 */
export function canAccessLearningPathway(user) {
  return true;
}

/**
 * Check if user has admin access
 */
export function isAdmin(user) {
  return user?.role === 'admin' || getUserAppRole(user) === 'admin';
}