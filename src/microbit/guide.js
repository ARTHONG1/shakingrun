import './guide.css';
const guide = document.getElementById('mbGuide');
for (const button of document.querySelectorAll('.mbHelp')) {
  button.onclick = () => { guide.showModal(); guide.scrollTop = 0; };
}
