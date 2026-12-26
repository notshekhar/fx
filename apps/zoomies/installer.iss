; Zoomies for Windows. package.ts gives Version, AppDir, OutDir and OutName.
[Setup]
; Never change it: it is how the next version finds this one.
AppId={{6E0B7C0B-9C3E-4B54-9D0A-2F1B7A5D3C41}
AppName=Zoomies
AppVersion={#Version}
AppPublisher=notshekhar
AppPublisherURL=https://github.com/notshekhar/zoomies
DefaultDirName={autopf}\Zoomies
DisableProgramGroupPage=yes
DisableDirPage=yes
; Only for whoever installs it, so nobody has to be an administrator.
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutDir}
OutputBaseFilename={#OutName}
SetupIconFile=assets\icon.ico
UninstallDisplayIcon={app}\Zoomies.exe
WizardStyle=modern
Compression=lzma2
SolidCompression=yes

[Files]
Source: "{#AppDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs

[Icons]
Name: "{autoprograms}\Zoomies"; Filename: "{app}\Zoomies.exe"

[Registry]
; "Open at login" is the app's own switch. It must not outlive the app.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueName: "electron.app.Zoomies"; ValueType: none; Flags: uninsdeletevalue dontcreatekey

[Run]
Filename: "{app}\Zoomies.exe"; Description: "Let them out"; Flags: nowait postinstall skipifsilent

[Code]
// It has no window that could be closed, so a pet that runs is asked to go in another way.
procedure SendHome;
var
  Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM Zoomies.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  SendHome;
  Result := '';
end;

function InitializeUninstall: Boolean;
begin
  SendHome;
  Result := True;
end;
