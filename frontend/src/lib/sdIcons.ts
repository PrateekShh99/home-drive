import AmazonS3Icon from '@spacedriveapp/assets/icons/AmazonS3.png';
import ArchiveDark from '@spacedriveapp/assets/icons/Archive.png';
import ArchiveLight from '@spacedriveapp/assets/icons/Archive_Light.png';
import AudioDark from '@spacedriveapp/assets/icons/Audio.png';
import AudioLight from '@spacedriveapp/assets/icons/Audio_Light.png';
import BackBlazeIcon from '@spacedriveapp/assets/icons/BackBlaze.png';
import BookDark from '@spacedriveapp/assets/icons/Book.png';
import BookLight from '@spacedriveapp/assets/icons/Book_Light.png';
import BoxIcon from '@spacedriveapp/assets/icons/Box.png';
import CloudSyncDark from '@spacedriveapp/assets/icons/CloudSync.png';
import CloudSyncLight from '@spacedriveapp/assets/icons/CloudSync_Light.png';
import DAVIcon from '@spacedriveapp/assets/icons/DAV.png';
import DatabaseDark from '@spacedriveapp/assets/icons/Database.png';
import DatabaseLight from '@spacedriveapp/assets/icons/Database_Light.png';
import DropboxIcon from '@spacedriveapp/assets/icons/Dropbox.png';
import GoogleDriveIcon from '@spacedriveapp/assets/icons/GoogleDrive.png';
import MegaIcon from '@spacedriveapp/assets/icons/Mega.png';
import OneDriveIcon from '@spacedriveapp/assets/icons/OneDrive.png';
import OpenStackIcon from '@spacedriveapp/assets/icons/OpenStack.png';
import PCloudIcon from '@spacedriveapp/assets/icons/PCloud.png';
import DocDark from '@spacedriveapp/assets/icons/Document_doc.png';
import DocLight from '@spacedriveapp/assets/icons/Document_doc_Light.png';
import DocumentDark from '@spacedriveapp/assets/icons/Document.png';
import DocumentLight from '@spacedriveapp/assets/icons/Document_Light.png';
import PdfDark from '@spacedriveapp/assets/icons/Document_pdf.png';
import PdfLight from '@spacedriveapp/assets/icons/Document_pdf_Light.png';
import XlsDark from '@spacedriveapp/assets/icons/Document_xls.png';
import XlsLight from '@spacedriveapp/assets/icons/Document_xls_Light.png';
import DriveDark from '@spacedriveapp/assets/icons/Drive.png';
import DriveLight from '@spacedriveapp/assets/icons/Drive_Light.png';
import ExecutableDark from '@spacedriveapp/assets/icons/Executable.png';
import ExecutableLight from '@spacedriveapp/assets/icons/Executable_Light.png';
import FolderDark from '@spacedriveapp/assets/icons/Folder.png';
import FolderLight from '@spacedriveapp/assets/icons/Folder_Light.png';
import HDDDark from '@spacedriveapp/assets/icons/HDD.png';
import HDDLight from '@spacedriveapp/assets/icons/HDD_Light.png';
import HomeDark from '@spacedriveapp/assets/icons/Home.png';
import HomeLight from '@spacedriveapp/assets/icons/Home_Light.png';
import ImageDark from '@spacedriveapp/assets/icons/Image.png';
import ImageLight from '@spacedriveapp/assets/icons/Image_Light.png';
import LaptopDark from '@spacedriveapp/assets/icons/Laptop.png';
import LaptopLight from '@spacedriveapp/assets/icons/Laptop_Light.png';
import MovieDark from '@spacedriveapp/assets/icons/Movie.png';
import MovieLight from '@spacedriveapp/assets/icons/Movie_Light.png';
import PC from '@spacedriveapp/assets/icons/PC.png';
import ServerDark from '@spacedriveapp/assets/icons/Server.png';
import ServerLight from '@spacedriveapp/assets/icons/Server_Light.png';
import TagsDark from '@spacedriveapp/assets/icons/Tags.png';
import TagsLight from '@spacedriveapp/assets/icons/Tags_Light.png';
import TerminalDark from '@spacedriveapp/assets/icons/Terminal.png';
import TerminalLight from '@spacedriveapp/assets/icons/Terminal_Light.png';
import TextDark from '@spacedriveapp/assets/icons/Text.png';
import TextLight from '@spacedriveapp/assets/icons/Text_Light.png';
import TextTxt from '@spacedriveapp/assets/icons/Text_txt.png';
import TrashDark from '@spacedriveapp/assets/icons/Trash.png';
import TrashLight from '@spacedriveapp/assets/icons/Trash_Light.png';
import UndefinedDark from '@spacedriveapp/assets/icons/Undefined.png';
import UndefinedLight from '@spacedriveapp/assets/icons/Undefined_Light.png';
import VideoDark from '@spacedriveapp/assets/icons/Video.png';
import VideoLight from '@spacedriveapp/assets/icons/Video_Light.png';
import type { DriveInfo, FileKind } from './types';

export function getCloudIconSrc(hint: string, dark: boolean): string {
  const s = (hint || '').toLowerCase();
  if (s.includes('gdrive') || s.includes('google_drive') || s.includes('google-drive') || s.includes('google drive')) {
    return GoogleDriveIcon;
  }
  if (s.includes('onedrive') || s.includes('one drive')) return OneDriveIcon;
  if (s.includes('dropbox')) return DropboxIcon;
  if (s.includes('backblaze') || s.includes('b2')) return BackBlazeIcon;
  if (s.includes('s3') || s.includes('amazon') || s.includes('aws') || s.includes('r2')) return AmazonS3Icon;
  if (s.includes('mega')) return MegaIcon;
  if (s.includes('pcloud')) return PCloudIcon;
  if (s.includes('box')) return BoxIcon;
  if (s.includes('webdav') || s.includes('dav')) return DAVIcon;
  if (s.includes('openstack')) return OpenStackIcon;
  return dark ? CloudSyncDark : CloudSyncLight;
}

export function getDriveIconSrc(
  drive: Pick<DriveInfo, 'isCloud' | 'label' | 'mountPoint' | 'diskKind'>,
  dark: boolean,
): string {
  if (drive.isCloud) {
    return getCloudIconSrc(`${drive.label} ${drive.mountPoint}`, dark);
  }
  return dark ? HDDDark : HDDLight;
}

export const sdIcons = {
  folder: (dark: boolean) => (dark ? FolderDark : FolderLight),
  home: (dark: boolean) => (dark ? HomeDark : HomeLight),
  hdd: (dark: boolean) => (dark ? HDDDark : HDDLight),
  drive: (dark: boolean) => (dark ? DriveDark : DriveLight),
  database: (dark: boolean) => (dark ? DatabaseDark : DatabaseLight),
  server: (dark: boolean) => (dark ? ServerDark : ServerLight),
  laptop: (dark: boolean) => (dark ? LaptopDark : LaptopLight),
  pc: PC,
  tags: (dark: boolean) => (dark ? TagsDark : TagsLight),
  trash: (dark: boolean) => (dark ? TrashDark : TrashLight),
  movie: (dark: boolean) => (dark ? MovieDark : MovieLight),
  image: (dark: boolean) => (dark ? ImageDark : ImageLight),
  video: (dark: boolean) => (dark ? VideoDark : VideoLight),
  audio: (dark: boolean) => (dark ? AudioDark : AudioLight),
  code: (dark: boolean) => (dark ? TerminalDark : TerminalLight),
};

export function getFileIconSrc(kind: FileKind, extension: string | undefined, dark: boolean): string {
  const ext = (extension || '').toLowerCase();
  if (kind === 'folder') return dark ? FolderDark : FolderLight;
  if (ext === 'pdf') return dark ? PdfDark : PdfLight;
  if (ext === 'doc' || ext === 'docx' || ext === 'odt' || ext === 'rtf') {
    return dark ? DocDark : DocLight;
  }
  if (ext === 'xls' || ext === 'xlsx' || ext === 'ods' || ext === 'csv') {
    return dark ? XlsDark : XlsLight;
  }
  if (ext === 'epub' || ext === 'mobi' || ext === 'azw3') {
    return dark ? BookDark : BookLight;
  }
  if (ext === 'txt' || ext === 'log') return TextTxt;

  switch (kind) {
    case 'image':
      return dark ? ImageDark : ImageLight;
    case 'video':
      return dark ? VideoDark : VideoLight;
    case 'audio':
      return dark ? AudioDark : AudioLight;
    case 'archive':
      return dark ? ArchiveDark : ArchiveLight;
    case 'pdf':
      return dark ? PdfDark : PdfLight;
    case 'document':
      return dark ? DocDark : DocLight;
    case 'spreadsheet':
      return dark ? XlsDark : XlsLight;
    case 'code':
      return dark ? TerminalDark : TerminalLight;
    case 'text':
      return dark ? TextDark : TextLight;
    case 'executable':
      return dark ? ExecutableDark : ExecutableLight;
    case 'presentation':
      return dark ? DocumentDark : DocumentLight;
    case 'other':
    default:
      return dark ? UndefinedDark : UndefinedLight;
  }
}

export function getSystemIcon(isWindows: boolean, dark: boolean): string {
  if (isWindows) return PC;
  return dark ? ServerDark : ServerLight;
}

export function supportsThumbnail(kind: FileKind, extension?: string): boolean {
  if (kind === 'image' || kind === 'video' || kind === 'audio') return true;
  const ext = (extension || '').toLowerCase();
  return ext === 'cbz' || ext === 'epub';
}

export function getShellIcon(dark: boolean): string {
  return dark ? TerminalDark : TerminalLight;
}
