import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { AuthenticationContext } from 'gitea-react-toolkit'
import Header from '@components/Header'
import Footer from '@components/Footer'
import Onboarding from '@components/Onboarding'
import CircularProgress from '@components/CircularProgress'
import { StoreContext } from '@context/StoreContext'
import { getBuildId } from '@utils/build'
import { APP_NAME, BASE_URL, PROD, QA, QA_BASE_URL } from '@common/constants'
import useValidateAccountSettings from '@hooks/useValidateAccountSettings'
import { useRouter } from 'next/router'

export default function Layout({
  children,
  showChildren,
  title = APP_NAME,
}) {
  const router = useRouter()
  const mainScreenRef = useRef(null)
  const [feedback, setFeedback_] = useState(null) // contains feedback data
  const {
    state: authentication,
    component: authenticationComponent,
  } = useContext(AuthenticationContext)

  function setFeedback(enable) {
    const feedbackDisplayed = !!feedback

    if (enable !== feedbackDisplayed) {
      if (enable) {
        setFeedback_(storeContext?.state) // add state data to send as feedback
      } else {
        setFeedback_(null)
      }
    }
  }

  const storeContext = useContext(StoreContext)
  const {
    state: {
      isAccountLayoutReady,
      languageId,
      mergeStatusForCards,
      owner,
      server,
      showAccountSetup,
      translate,
    },
    actions: {
      setCurrentLayout,
      setMainScreenRef,
      setServer,
      setShowAccountSetup,
    },
  } = storeContext

  useEffect(() => {
    setMainScreenRef(mainScreenRef)
  }, [ mainScreenRef?.current ])

  useEffect(() => {
    const params = router?.query

    if (typeof params?.server === 'string') { // if URL param given
      let serverID_ = params.server.toUpperCase() === QA ? QA : PROD
      let server_ = (serverID_ === QA) ? QA_BASE_URL : BASE_URL
      if (params.server?.length === 0){
        server_ = (process.env.NEXT_PUBLIC_BUILD_CONTEXT === 'production') ? BASE_URL : QA_BASE_URL
        serverID_ = (server_ === QA_BASE_URL) ? QA : PROD
      }

      if (server !== server_) {
        console.log(`_app.js - On init switching server to: ${serverID_}, url server param '${params.server}', old server ${server}, reloading page`)
        setServer(server_) // persist server selection in localstorage
        router.push(`/?server=${serverID_}`) // reload page
      }
    }
  }, [router?.query]) // TRICKY query property not loaded on first pass, so watch for change

  const buildId = useMemo(getBuildId, [])
  // the organization and language may still come from the user's Door43 account, and then the setup isn't needed
  const isLoadingSettings = authentication && !isAccountLayoutReady
  useValidateAccountSettings(isAccountLayoutReady && authentication, showAccountSetup, languageId, owner, setShowAccountSetup)

  return (
    <div
      className='h-screen w-screen flex flex-col'
      ref={mainScreenRef}
    >
      <Header
        authentication={authentication || {}}
        feedback={feedback}
        mergeStatusForCards={mergeStatusForCards}
        resetResourceLayout={() => setCurrentLayout(null)}
        setFeedback={setFeedback}
        title={title}
        translate={translate}
      />
      <main className='flex flex-1 flex-col w-auto m-0 bg-gray-200'>
        {showChildren || (authentication && !showAccountSetup) ? (
          children
        ) : (
          <>
            {isLoadingSettings && <CircularProgress size={180} />}
            {!isLoadingSettings && (
              <Onboarding
                authentication={authentication}
                authenticationComponent={authenticationComponent}
              />
            )}
          </>
        )}
      </main>
      <Footer
        buildHash={buildId?.hash}
        buildVersion={buildId?.version}
        serverID={(server === QA_BASE_URL) ? QA : ''}
      />
    </div>
  )
}

Layout.propTypes = {
  title: PropTypes.string,
  showChildren: PropTypes.bool,
  children: PropTypes.node.isRequired,
}
