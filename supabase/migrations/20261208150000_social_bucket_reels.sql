-- Instagram post sync, part 3 (2026-12-08): the `social` bucket also takes the reels the post generator makes (MP4,
-- H.264, a few hundred KB each) and their JPEG covers. Only Main writes them, with the service key, under auto/; the
-- site's admin rule (part 2) is unchanged and the queue (part 1) still takes only .jpg pictures. 50 MB is the free
-- plan's upload cap and far above a 15-second reel. Nothing is replaced or removed.
update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'video/mp4'], file_size_limit = 52428800
 where id = 'social';
