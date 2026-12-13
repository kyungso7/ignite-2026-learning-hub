export function hasVerifiedEmail(user){return !!(user?.id&&user.email&&user.email_confirmed_at&&!user.is_anonymous);}
