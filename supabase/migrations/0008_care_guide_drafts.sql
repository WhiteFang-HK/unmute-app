-- UNMUTE 0008: the four starter guides added in 0007 stay drafts until a
-- professional reviews them. Drafts are visible to staff only (articles_read policy).
update public.articles
   set published = false
 where slug in ('money-and-property-basics', 'looking-after-yourself', 'staying-safe', 'telling-family');
