# Files

Images live under **Content → Files**. Every user has their own files; images are used in the content of posts and cards, as cover images, in card galleries, as social sharing images and as profile pictures. Images are the only kind of file for now.

## Finding files

The page lists your files, newest first. The buttons above the list narrow it down:

| Button       | Shows                                                                        |
| ------------ | ---------------------------------------------------------------------------- |
| **All**      | Every file                                                                   |
| **In posts** | Files that a post uses now, and the posts they belong to                     |
| **In cards** | Files that a card uses now, and the cards they belong to                     |
| **Not used** | Files that nothing uses, not even an earlier version, so they can be deleted |

**In posts** and **In cards** also list the posts or cards that have files, with the number of files of each. Choose one to see only its files. The 60 most recently changed are listed; for an older one, open the post or card and choose **Files** next to **Revision history**.

Admins and the founder can switch from **My files** to **Everyone's files**. The files of other people can be looked at, but only their owner can describe, edit or delete them.

Choose a file to open it. Its page shows the dimensions, the size, who uploaded it and when, its address, and **Where it is used**: every post and card that uses the image, and whether as cover, in the text, in the gallery or as social sharing image. A post that only used the image in an earlier version is marked **Earlier version only**. Authors see their own posts and cards in this list; a use in somebody else's post is not named.

## Uploading

Choose **Upload image**, pick a file and choose **Upload**. You can also upload directly from the image picker of the editor.

| Limit       | Value                                         |
| ----------- | --------------------------------------------- |
| Formats     | JPEG, PNG, WebP, GIF (also animated) and AVIF |
| File size   | 10 MB                                         |
| Image size  | 40 megapixels                                 |
| Upload rate | 30 uploads per minute and user                |

The format is recognised from the content of the file, never from its name or the type your browser reports. SVG and every other format are refused.

Each upload is decoded and re-encoded into WebP images of 480, 960 and 1600 pixels width plus the original size. Metadata such as EXIF data and GPS coordinates is removed, and the original file is not kept. Readers' browsers pick the size that fits their screen.

## Alternative texts

Alternative text describes an image for people who cannot see it and for search engines. Open an image to write one per enabled content language, so that each translation of a post shows the description in its own language. The editor also asks for an alt text when you insert an image.

## Using images

- **In the content**: the **Image** block opens your files; choose **Insert this image**.
- **As cover image**: in the **Post settings** of a post.
- **As social sharing image**: in the **Search and sharing** fields of a translation.
- **As profile picture**: under **My account → Profile**; the picture is cropped to a square.

You can only use your own images. This keeps authors from publishing somebody else's pictures by accident.

## Editing images

Open an image and choose **Edit image** to change it:

- **Turn left** and **Turn right** turn the image by a quarter; **Mirror left to right** and **Mirror top to bottom** flip it.
- **Crop**: drag on the image to choose the part to keep, move the frame or drag its corners. A shape such as **1:1** or **16:9** keeps the frame in that proportion, and the four number fields set the frame exactly, in percent of the image. **Whole image** removes the crop.
- **Adjust**: brightness, contrast and saturation, and **Black and white**.

The preview shows the result; its colors can differ slightly from the saved image. **Save as a new image** stores the result as a new file and opens it. The original stays as it is, and so does every post and card that uses it: an address of an image never changes what it shows, which is what lets browsers keep images for a long time. To show the edited image, choose it in the post or card as you would any other image; for a published post this is a normal change that follows the usual review. The new file gets the alternative texts of the original and links back to it.

An edit starts from the largest stored size of the image, since the uploaded file is not kept. Editing an edited image again therefore compresses it once more; for the best quality, make all changes in one go. Animated images cannot be edited, and the result must be at least 16 pixels wide and high. Edits count towards the upload rate.

## Deleting

Open an image and choose **Delete** to remove it and all of its sizes permanently. Images that are used by a post revision, also an earlier one, as a cover, in a gallery, as a sharing image or as a profile picture are marked **In use** and cannot be deleted. Deleting a post leaves its images in your files. Deleting an image leaves the images that were edited from it.

## Privacy of image addresses

Images are served from addresses such as `/media/<id>/960.webp`. The IDs are long random values, so nobody can guess them, but the addresses are public: anyone who has the link can open an image, even one that is only used in an unpublished draft. Do not upload images that must stay private.

Images are sent with a long cache lifetime, a fixed content type and a restrictive Content Security Policy, so a browser never treats them as anything but an image.
