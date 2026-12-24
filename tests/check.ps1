# Verify the file-only sample with a temporary browser profile and no live server.
$ErrorActionPreference='Stop'
$dir=New-Item -ItemType Directory -Path (Join-Path $env:TEMP ("carenet-test-"+[guid]::NewGuid()))
Copy-Item "$PSScriptRoot/../sd/carenet/www/*" -Destination $dir
Copy-Item "$PSScriptRoot/demo.js" -Destination $dir
$browser=@("$env:ProgramFiles/Google/Chrome/Application/chrome.exe", "${env:ProgramFiles(x86)}/Microsoft/Edge/Application/msedge.exe") |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (!$browser) { throw 'Install Chrome or Edge to run this test.' }
$doc=(Get-Content "$dir/index.html" -Raw -Encoding UTF8).Replace('</head>','<script src="demo.js" defer></script></head>')
Set-Content "$dir/test.html" $doc -Encoding UTF8
foreach($width in 375,768,1200) {
  $frame="<iframe width='$width' height='830' src='test.html'></iframe><script>const timer=setInterval(()=>{document.title=document.querySelector('iframe').contentDocument.title;if(/^(PASS|FAIL)/.test(document.title))clearInterval(timer)},50)</script>"
  Set-Content "$dir/frame.html" $frame -Encoding UTF8
  $dest="$dir/result.html"
  $options=@('--headless','--no-first-run','--allow-file-access-from-files','--disable-background-networking',
    "--user-data-dir=`"$dir/profile-$width`"","--window-size=1300,910",'--virtual-time-budget=6000000','--dump-dom',([uri]"$dir/frame.html").AbsoluteUri)
  Start-Process -FilePath $browser -WindowStyle Hidden -ArgumentList $options -RedirectStandardOutput $dest -Wait
  $result=Get-Content $dest -Raw
  if($result -notmatch "<title>PASS $width</title>"){throw "Preview check failed at $width px. See $dest"}
  Write-Output "PASS $width px"
}

