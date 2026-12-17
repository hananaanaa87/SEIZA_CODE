function SeizaCode(props) {
  if (!props.url) return null;
  return (
    <div>
      <img src={props.url} alt="SEIZAコード" width={300} />
    </div>
  );
}

export default SeizaCode;
