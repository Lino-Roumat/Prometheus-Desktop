import { type ComponentType, type CSSProperties } from "react";
import type { LucideProps } from "lucide-react";
import pixel from "../lib/pixelIcons.json";
import {
  AlertTriangle as LAlertTriangle,
  Play as LPlay,
  Power as LPower,
  Terminal as LTerminal,
  HardDrive as LHardDrive,
  Radar as LRadar,
  ArrowLeft as LArrowLeft,
  ArrowRight as LArrowRight,
  ArrowUp as LArrowUp,
  AtSign as LAtSign,
  BookMarked as LBookMarked,
  BookmarkPlus as LBookmarkPlus,
  Brain as LBrain,
  Briefcase as LBriefcase,
  Check as LCheck,
  CheckCircle2 as LCheckCircle2,
  ChevronDown as LChevronDown,
  ChevronLeft as LChevronLeft,
  ChevronRight as LChevronRight,
  ClipboardList as LClipboardList,
  Copy as LCopy,
  Cloud as LCloud,
  Cpu as LCpu,
  KeyRound as LKeyRound,
  Download as LDownload,
  Eye as LEye,
  FileDown as LFileDown,
  FileImage as LFileImage,
  Database as LDatabase,
  Folder as LFolder,
  Globe as LGlobe,
  Info as LInfo,
  Palette as LPalette,
  Heart as LHeart,
  FileText as LFileText,
  FolderInput as LFolderInput,
  FolderPlus as LFolderPlus,
  Languages as LLanguages,
  Book as LBook,
  BookOpen as LBookOpen,
  Clock as LClock,
  ExternalLink as LExternalLink,
  Upload as LUpload,
  Keyboard as LKeyboard,
  SlidersHorizontal as LSliders,
  Code2 as LCode2,
  Image as LImage,
  Wand2 as LWand2,
  CircleAlert as LCircleAlert,
  Bell as LBell,
  Lightbulb as LLightbulb,
  Sparkles as LSparkles,
  Loader2 as LLoader2,
  Menu as LMenu,
  MessageSquare as LMessageSquare,
  MessageSquareShare as LMessageSquareShare,
  Minus as LMinus,
  MoreHorizontal as LMoreHorizontal,
  NotebookPen as LNotebookPen,
  PanelLeft as LPanelLeft,
  PanelLeftClose as LPanelLeftClose,
  Pencil as LPencil,
  Pin as LPin,
  PinOff as LPinOff,
  Plus as LPlus,
  SquarePen as LSquarePen,
  GitBranch as LGitBranch,
  UserRound as LUserRound,
  RefreshCw as LRefreshCw,
  RotateCcw as LRotateCcw,
  ScrollText as LScrollText,
  Search as LSearch,
  Settings as LSettings,
  Settings2 as LSettings2,
  ShieldAlert as LShieldAlert,
  ShieldCheck as LShieldCheck,
  Smile as LSmile,
  Square as LSquare,
  Star as LStar,
  Trash2 as LTrash2,
  Volume2 as LVolume2,
  Wrench as LWrench,
  X as LX,
  XCircle as LXCircle,
} from "lucide-react";

/**
 * Every icon in the app comes from here. The user picks Line or Pixel in Settings > Appearance; the pixel
 * icon is shown instead of the line one (switched by CSS on html[data-icons], see index.css) for the icons that have one.
 */
const PX = pixel as Record<string, string>;

function make(Lucide: ComponentType<LucideProps>, px?: string, rotate = 0) {
  return function Icon({ size = 24, className = "", style, ...rest }: LucideProps) {
    if (!px || !PX[px]) return <Lucide size={size} className={className} style={style} {...rest} />;
    const box: CSSProperties = { width: size, height: size, ...style };
    return (
      <span className={`pm-icon ${className}`} style={box}>
        <Lucide size={size} className="pm-icon-smooth" {...rest} />
        <svg
          className="pm-icon-pixel"
          viewBox="0 0 12 12"
          width={size}
          height={size}
          shapeRendering="crispEdges"
          fill="currentColor"
          style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}
          dangerouslySetInnerHTML={{ __html: PX[px] }}
        />
      </span>
    );
  };
}

export const AlertTriangle = LAlertTriangle;
export const Play = LPlay;
export const Power = LPower;
export const Terminal = LTerminal;
export const HardDrive = LHardDrive;
export const Radar = LRadar;
export const ArrowLeft = LArrowLeft;
export const ArrowRight = LArrowRight;
export const ArrowUp = make(LArrowUp, "send");
export const AtSign = LAtSign;
export const BookMarked = make(LBookMarked, "book");
export const BookmarkPlus = LBookmarkPlus;
export const Brain = make(LBrain, "memory");
export const Briefcase = make(LBriefcase, "folder");
export const Check = make(LCheck, "check");
export const CheckCircle2 = make(LCheckCircle2, "check");
export const ChevronDown = make(LChevronDown, "chevron", 90);
export const ChevronLeft = LChevronLeft;
export const ChevronRight = make(LChevronRight, "chevron");
export const ClipboardList = LClipboardList;
export const Copy = make(LCopy, "copy");
export const Cpu = LCpu;
export const Cloud = LCloud;
export const KeyRound = LKeyRound;
export const Download = LDownload;
export const Eye = LEye;
export const FileDown = LFileDown;
export const FileImage = LFileImage;
export const Folder = make(LFolder, "folder");
export const FolderInput = LFolderInput;
export const FolderPlus = LFolderPlus;
export const Languages = LLanguages;
export const Library = make(LBook, "book");
export const BookOpen = LBookOpen;
export const Clock = LClock;
export const ExternalLink = LExternalLink;
export const Upload = LUpload;
export const Keyboard = LKeyboard;
export const Sliders = LSliders;
export const Code2 = LCode2;
export const ImageIcon = LImage;
export const Wand2 = LWand2;
export const CircleAlert = LCircleAlert;
export const Bell = LBell;
export const Loader2 = LLoader2;
export const Menu = LMenu;
export const MessageSquare = make(LMessageSquare, "chat");
export const MessageSquareShare = LMessageSquareShare;
export const Minus = LMinus;
export const MoreHorizontal = LMoreHorizontal;
export const NotebookPen = make(LNotebookPen, "pencil");
export const PanelLeft = LPanelLeft;
export const PanelLeftClose = LPanelLeftClose;
export const Pencil = make(LPencil, "pencil");
export const Pin = make(LPin, "pin");
export const PinOff = LPinOff;
export const Plus = make(LPlus, "plus");
export const SquarePen = LSquarePen;
export const GitBranch = LGitBranch;
export const UserRound = LUserRound;
export const RefreshCw = LRefreshCw;
export const RotateCcw = LRotateCcw;
export const ScrollText = LScrollText;
export const Search = make(LSearch, "search");
export const Settings = LSettings;
export const Settings2 = make(LSettings2, "gear");
export const ShieldAlert = LShieldAlert;
export const ShieldCheck = LShieldCheck;
export const Smile = LSmile;
export const Square = make(LSquare, "stop");
export const Star = LStar;
export const Trash2 = make(LTrash2, "trash");
export const Volume2 = LVolume2;
export const Wrench = LWrench;
export const X = make(LX, "close");
export const XCircle = LXCircle;
export const Lightbulb = make(LLightbulb, "bulb");
export const Database = LDatabase;
export const Globe = make(LGlobe, "globe");
export const Info = LInfo;
export const Palette = LPalette;
export const Heart = LHeart;
export const FileText = LFileText;
export const Sparkles = LSparkles;
